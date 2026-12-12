import { auth, db, el, show, member, today, profileRef, count, quota, errorText, money, planPrices, servicePrices, paymentRef } from './script.js?rev=payments1';
import { doc, collection, getDocsFromServer, getDocFromServer, runTransaction, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';

async function payment() {
    await auth.authStateReady();
    if (!member()) { show('status', 'Please log in to pay for membership.'); el('payLogin').hidden = false; return; }
    const profile = await getDocFromServer(profileRef());
    if (!profile.exists()) { show('status', 'Finish your profile in My Account first.'); return; }
    const plan = profile.data().plan;
    el('payPlan').textContent = plan + ' | ' + money(planPrices[plan]) + ' per month';
    if (plan === 'Pay-As-You-Go') { show('status', 'No monthly fee. Pay for individual sessions on the booking page.'); return; }
    const form = el('payForm'), month = el('payMonth'), button = form.querySelector('button');
    month.min = today().slice(0, 7);
    const requested = new URLSearchParams(location.search).get('month');
    month.value = requested && /^\d{4}-\d{2}$/.test(requested) && requested >= month.min ? requested : month.min;
    form.hidden = false; show('status', '');
    async function check() {
        const selected = month.value;
        button.disabled = true;
        if (!selected || selected < month.min) return;
        try {
            const existing = await getDocFromServer(paymentRef(selected));
            if (month.value !== selected) return;
            show('status', existing.exists() ? 'Membership payment already recorded for ' + selected + '.' : 'Amount due: ' + money(planPrices[plan]));
            button.disabled = existing.exists();
        } catch (error) { show('status', errorText(error), true); }
    }
    month.addEventListener('change', check);
    form.addEventListener('submit', async event => {
        event.preventDefault(); button.disabled = true; month.disabled = true;
        const selected = month.value, reference = paymentRef(selected);
        try {
            await runTransaction(db, async transaction => {
                if ((await transaction.get(reference)).exists()) throw new Error('This month has already been paid.');
                transaction.set(reference, { month: selected, plan, amount: planPrices[plan], status: 'Simulated', created: serverTimestamp() });
            });
            show('status', 'Payment recorded: ' + money(planPrices[plan]) + '. Receipt: membership-' + selected + '. No money was charged.');
            el('payReceipt').hidden = false;
        } catch (error) { show('status', error.code ? errorText(error) : error.message, true); button.disabled = false; }
        month.disabled = false;
    });
    await check();
}

function cell(row, value) { const td = document.createElement('td'); td.textContent = String(value ?? ''); row.append(td); return td; }
function addButton(parent, label, action) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'button'; button.textContent = label;
    button.addEventListener('click', async () => { button.disabled = true; try { await action(); } catch (error) { show('adminStatus', error.code ? errorText(error) : error.message, true); button.disabled = false; } });
    parent.append(button);
}
async function adminAllowed() { return member() && (await getDocFromServer(doc(db, 'admins', auth.currentUser.uid))).exists(); }
let adminData = {};
async function loadAdmin() {
    if (!await adminAllowed()) throw new Error('Admin access required.');
    const members = await getDocsFromServer(collection(db, 'membersV4'));
    const enquiries = await getDocsFromServer(collection(db, 'enquiriesV4'));
    const slots = await getDocsFromServer(collection(db, 'slotsV4'));
    const appointments = [], payments = [], profiles = [];
    await Promise.all(members.docs.map(async record => {
        const data = record.data(); profiles.push({ uid: record.id, ...data });
        const [bookings, bills] = await Promise.all([getDocsFromServer(collection(record.ref, 'appointments')), getDocsFromServer(collection(record.ref, 'payments'))]);
        bookings.forEach(item => appointments.push({ ref: item.ref, uid: record.id, name: data.name, ...item.data() }));
        bills.forEach(item => payments.push({ name: data.name, ...item.data(), description: 'Membership ' + item.id }));
    }));
    for (const a of appointments) if (Number.isInteger(a.amount)) payments.push({ name: a.name, description: a.activity + ' ' + a.day, amount: a.amount, status: a.status === 'Cancelled' ? 'Cancelled (simulated)' : a.amount ? 'Simulated' : 'Included' });
    const active = appointments.filter(a => a.status !== 'Cancelled');
    const inbox = enquiries.docs.map(item => ({ ref: item.ref, ...item.data() }));
    const revenue = payments.filter(p => !p.status.startsWith('Cancelled')).reduce((sum, p) => sum + p.amount, 0);
    el('stats').textContent = profiles.length + ' members | ' + active.length + ' active bookings | ' + money(revenue) + ' recorded payments | ' + inbox.filter(x => x.status !== 'Resolved').length + ' open enquiries';
    adminData = { profiles, appointments, payments, inbox, slots: slots.docs.map(item => item.data()) };
    for (const id of ['membersBody','bookingsBody','paymentsBody','enquiriesBody','slotsBody']) el(id).replaceChildren();
    for (const p of profiles) {
        const row = el('membersBody').insertRow(); cell(row,p.name); cell(row,p.email); cell(row,p.plan);
    }
    for (const a of appointments) {
        const row = el('bookingsBody').insertRow(); [a.name,a.activity,a.day,a.time,a.plan,a.status || 'Confirmed',Number.isInteger(a.amount) ? money(a.amount) : 'Earlier booking'].forEach(v=>cell(row,v));
        const action = cell(row,'');
        if (a.status !== 'Cancelled') addButton(action,'Cancel',async()=>{
            if (!confirm('Cancel this reservation and release its place?')) { await loadAdmin(); return; }
            await runTransaction(db, async transaction => {
                const fresh = await transaction.get(a.ref);
                if (!fresh.exists() || fresh.data().status === 'Cancelled') throw new Error('Booking already cancelled.');
                const item = fresh.data(), slot = doc(db,'slotsV4',a.ref.id);
                const slotRecord = await transaction.get(slot);
                const q = quota(item.plan,item.activity,item.day);
                const usage = q ? doc(db,'membersV4',a.uid,'usage',q.id) : null;
                const used = usage ? await transaction.get(usage) : null;
                if (slotRecord.exists() && count(slotRecord)>0) transaction.update(slot,{count:count(slotRecord)-1});
                if (used && used.exists() && count(used)>0) transaction.update(usage,{count:count(used)-1});
                transaction.update(a.ref,{status:'Cancelled'});
            });
            await loadAdmin(); show('adminStatus','Booking cancelled. No real refund is due.');
        });
    }
    for (const p of payments) { const row=el('paymentsBody').insertRow(); [p.name,p.description,money(p.amount),p.status].forEach(v=>cell(row,v)); }
    for (const e of inbox) {
        const row=el('enquiriesBody').insertRow(); [e.name,e.email,e.subject,e.message,e.status||'Open',e.quote != null ? money(e.quote) : ''].forEach(v=>cell(row,v));
        const action=cell(row,'');
        if (e.status !== 'Resolved') addButton(action,'Resolve',async()=>{await updateDoc(e.ref,{status:'Resolved'});await loadAdmin();});
        if (e.subject === 'Custom Plans') addButton(action,'Quote',async()=>{
            const value=prompt('Quotation amount in PKR',e.quote ?? 10000); if(value===null){await loadAdmin();return;}
            const amount=Number(value); if(!Number.isInteger(amount)||amount<0)throw new Error('Enter a whole PKR amount.');
            await updateDoc(e.ref,{quote:amount,status:'Quoted'});await loadAdmin();
        });
    }
    for(const s of adminData.slots){const row=el('slotsBody').insertRow();[s.activity,s.day,s.time,s.count].forEach(v=>cell(row,v));}
    show('adminStatus','Records loaded from Firebase.');
}
function exportCSV(){
    const rows=[['Type','Name','Description','Amount PKR','Status'],...adminData.payments.map(p=>['Payment',p.name,p.description,p.amount,p.status]),...adminData.appointments.map(a=>['Booking',a.name,a.activity+' '+a.day+' '+a.time,a.amount??'',a.status||'Confirmed'])];
    const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='harbour-report.csv';a.click();URL.revokeObjectURL(url);
}
async function admin() {
    await auth.authStateReady();
    const form=el('adminForm'), button=form.querySelector('button');
    async function openDashboard(){
        if(!await adminAllowed()){show('adminStatus','This account is not authorised for staff access.',true);return;}
        form.hidden=true;el('dashboard').hidden=false;await loadAdmin();
    }
    button.disabled=false;
    el('adminLogout').addEventListener('click',async()=>{await signOut(auth);location.reload();});
    el('refreshAdmin').addEventListener('click',async()=>{try{await loadAdmin();}catch(e){show('adminStatus',errorText(e),true);}});
    el('exportAdmin').addEventListener('click',()=>{if(adminData.payments)exportCSV();});
    el('adminSearch').addEventListener('input',()=>{const query=el('adminSearch').value.toLowerCase();document.querySelectorAll('#dashboard tbody tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(query));});
    form.addEventListener('submit',async event=>{
        event.preventDefault();button.disabled=true;
        try{
            const username=el('adminName').value.trim().toLowerCase();
            await signInWithEmailAndPassword(auth,username==='admin123'?'admin123@example.com':username,el('adminPassword').value);
            await openDashboard();
        }catch(error){show('adminStatus',errorText(error),true);}
        button.disabled=false;
    });
    if(await adminAllowed())await openDashboard();else show('adminStatus','Sign in with your authorised staff account.');
}
(async()=>{try{if(el('payForm'))await payment();if(el('adminForm'))await admin();}catch(error){show(el('adminForm')?'adminStatus':'status',errorText(error),true);console.error(error);}})();
