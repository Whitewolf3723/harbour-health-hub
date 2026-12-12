import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInAnonymously, signOut } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import { getFirestore, doc, getDocFromServer, getDocsFromServer, setDoc, collection, addDoc, runTransaction } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBXfYaJnTrXpm4lPSRG2M4lktv-d4-y1DE",
    authDomain: "harbour-health-hub.firebaseapp.com",
    projectId: "harbour-health-hub",
    storageBucket: "harbour-health-hub.firebasestorage.app",
    messagingSenderId: "478585391367",
    appId: "1:478585391367:web:1177b300bddb319aac5da2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const fitness = ["Yoga", "Pilates", "Low-impact Cardio"];
const groups = [...fitness, "Stress Management", "Group Meditation", "Corporate Wellbeing"];
const consultations = ["General Health Consultation", "Physiotherapy", "Mental Wellbeing Counselling", "Nutrition Advice"];
const plans = ["Premium", "Standard", "Pay-As-You-Go"];
const planPrices = { Premium: 5000, Standard: 3000, "Pay-As-You-Go": 0 };
const servicePrices = {"General Health Consultation": 2000, "Physiotherapy": 3000, "Mental Wellbeing Counselling": 3500, "Nutrition Advice": 1800, "Yoga": 600, "Pilates": 800, "Low-impact Cardio": 500, "Health Check": 1500, "Stress Management": 1200, "Group Meditation": 500, "Corporate Wellbeing": 5000, "Monthly Wellbeing Check": 1500};
function money(amount) { return "PKR " + Number(amount).toLocaleString("en-PK"); }
function paymentRef(month) { return doc(db, "membersV4", auth.currentUser.uid, "payments", month); }
function bookingPrice(plan, activity) {
    if ((plan !== "Pay-As-You-Go" && fitness.includes(activity)) || (plan === "Premium" && activity === "Monthly Wellbeing Check")) return 0;
    return Math.round(servicePrices[activity] * (plan === "Premium" && activity === "Stress Management" ? 0.9 : 1));
}
const benefits = {
    Premium: "Unlimited fitness classes, reserved 9 AM consultation slots, one wellbeing check per month and a demo 10% workshop discount.",
    Standard: "Up to six fitness classes per month, standard consultations and online resources.",
    "Pay-As-You-Go": "Individual sessions without a long-term commitment; one group session per month."
};

function el(id) { return document.getElementById(id); }
function show(id, text, error = false) {
    el(id).textContent = text;
    el(id).style.color = error ? "#a51c1c" : "#135d59";
}
function member() { return auth.currentUser && !auth.currentUser.isAnonymous; }
function today() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function profileRef() { return doc(db, "membersV4", auth.currentUser.uid); }
function appointmentRef(id) { return doc(db, "membersV4", auth.currentUser.uid, "appointments", id); }
function usageRef(id) { return doc(db, "membersV4", auth.currentUser.uid, "usage", id); }
function slotId(activity, day, time) { return activity + "_" + day + "_" + time; }
function capacity(activity) { return groups.includes(activity) ? 8 : 1; }
function quota(plan, activity, day) {
    let month = day.slice(0, 7);
    if (plan === "Standard" && fitness.includes(activity)) return { id: month + "_fitness", limit: 6 };
    if (plan === "Pay-As-You-Go" && groups.includes(activity)) return { id: month + "_group", limit: 1 };
    if (plan === "Premium" && activity === "Monthly Wellbeing Check") return { id: month + "_wellbeing", limit: 1 };
    return null;
}
function count(snapshot) { return snapshot.exists() ? snapshot.data().count : 0; }
function errorText(error) {
    if (error.code === "auth/email-already-in-use") return "This account already exists. Please log in.";
    if (error.code === "auth/invalid-credential" || error.code === "auth/wrong-password" || error.code === "auth/user-not-found") return "Incorrect email or password.";
    if (error.code === "auth/operation-not-allowed") return "Authentication is not enabled in Firebase.";
    if (error.code === "permission-denied") return "Database permission denied. Check the current Firestore rules.";
    if (error.code === "auth/weak-password") return "Choose a password with at least 6 characters.";
    return "Unable to complete the request. Check your connection and Firebase setup.";
}
async function saveProfile() {
    await setDoc(profileRef(), { name: el("name").value.trim(), email: auth.currentUser.email, plan: el("plan").value });
}

function registration() {
    let form = el("registerForm");
    let button = form.querySelector("button");
    let plan = new URLSearchParams(location.search).get("plan");
    if (plans.includes(plan)) el("plan").value = plan;
    if (member()) { show("status", "Already logged in. Open My Account to continue."); return; }
    button.disabled = false;
    show("status", "");
    form.addEventListener("submit", async event => {
        event.preventDefault();
        button.disabled = true;
        try {
            await createUserWithEmailAndPassword(auth, el("email").value.trim().toLowerCase(), el("password").value);
            await saveProfile();
            location.href = "account.html";
        } catch (error) {
            show("status", member() ? "Account created, but membership was not saved. Open My Account to finish setup." : errorText(error), true);
            button.disabled = member();
            console.error(error);
        }
    });
}

function login() {
    let form = el("loginForm");
    let button = form.querySelector("button");
    if (member()) { location.replace("account.html"); return; }
    button.disabled = false;
    show("status", "");
    form.addEventListener("submit", async event => {
        event.preventDefault();
        button.disabled = true;
        try {
            await signInWithEmailAndPassword(auth, el("email").value.trim().toLowerCase(), el("password").value);
            location.href = "account.html";
        } catch (error) {
            show("status", errorText(error), true);
            button.disabled = false;
            console.error(error);
        }
    });
}

async function account() {
    if (!member()) { el("loginLinks").hidden = false; show("status", "Please log in to view your account."); return; }
    let profile = await getDocFromServer(profileRef());
    if (!profile.exists()) {
        show("status", "Choose your demo membership to finish account setup.");
        el("completeProfile").hidden = false;
        el("completeProfile").addEventListener("submit", async event => {
            event.preventDefault();
            let button = el("completeProfile").querySelector("button");
            button.disabled = true;
            try { await saveProfile(); location.reload(); }
            catch (error) { show("status", errorText(error), true); button.disabled = false; }
        });
        let logout = document.createElement("button");
        logout.type = "button"; logout.className = "button"; logout.textContent = "Logout";
        logout.addEventListener("click", async () => { await signOut(auth); location.href = "login.html"; });
        el("completeProfile").append(logout);
        return;
    }
    let data = profile.data();
    el("memberName").textContent = "Welcome, " + data.name;
    el("memberPlan").textContent = "Membership: " + data.plan + " | " + money(planPrices[data.plan]) + " per month";
    el("memberEmail").textContent = data.email;
    el("benefits").textContent = benefits[data.plan];
    el("accountContent").hidden = false;
    show("status", "");
    el("logout").addEventListener("click", async () => {
        try { await signOut(auth); location.href = "login.html"; }
        catch (error) { show("status", errorText(error), true); }
    });
    let month = today().slice(0, 7);
    let bills = await getDocsFromServer(collection(profileRef(), "payments"));
    let paid = bills.docs.some(b => b.id === month && b.data().plan === data.plan);
    el("paymentState").textContent = data.plan === "Pay-As-You-Go" ? "No monthly fee." : paid ? "Membership paid for " + month : "Membership payment due for " + month;
    for (let bill of bills.docs) {
        let b = bill.data(); let line = document.createElement("p");
        line.textContent = "Receipt membership-" + bill.id + " | " + b.plan + " | " + money(b.amount) + " | Simulated";
        el("paymentHistory").append(line);
    }
    let suffix = data.plan === "Standard" ? "fitness" : data.plan === "Pay-As-You-Go" ? "group" : "wellbeing";
    let limit = data.plan === "Standard" ? 6 : 1;
    let used = count(await getDocFromServer(usageRef(month + "_" + suffix)));
    el("usage").textContent = "This month: " + used + " of " + limit + " " + suffix + " bookings used.";
    let records = await getDocsFromServer(collection(profileRef(), "appointments"));
    let items = records.docs.map(record => record.data()).sort((a,b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
    if (!items.length) el("history").textContent = "No bookings yet.";
    for (let item of items) {
        let card = document.createElement("div");
        card.className = "card";
        card.textContent = item.activity + " | " + item.day + " | " + item.time + " | " + (item.status || "Confirmed") + (Number.isInteger(item.amount) ? " | Receipt: " + money(item.amount) + " (simulated)" : " | Earlier booking") + (item.discount ? " | " + item.discount + "% demo workshop discount" : "");
        el("history").append(card);
    }
}

async function booking() {
    if (!member()) { show("bookingMessage", "Log in or register to make a booking."); el("bookingLogin").hidden = false; return; }
    let profile = await getDocFromServer(profileRef());
    if (!profile.exists()) { show("bookingMessage", "Complete your membership in My Account first.", true); return; }
    let plan = profile.data().plan;
    let form = el("bookingForm");
    let service = el("service"), date = el("date"), time = el("time");
    let button = form.querySelector("button");
    form.hidden = false;
    show("bookingMessage", "");
    el("bookingPlan").textContent = "Your membership: " + plan + ". " + benefits[plan];
    date.min = today();
    for (let option of time.options) option.value = option.value;
    if (plan !== "Premium") service.querySelector('option[value="Monthly Wellbeing Check"]')?.remove();
    for (let option of service.options) if (option.textContent === "Monthly Wellbeing Check" && plan !== "Premium") option.remove();
    let revision = 0;
    async function updateTimes() {
        let current = ++revision;
        let activity = service.value, day = date.value;
        time.value = "";
        time.disabled = true;
        button.disabled = true;
        show("availability", "");
        el("checkoutTotal").textContent = activity ? "Session price: " + money(bookingPrice(plan, activity)) : "Select a service to see the total.";
        el("membershipPay").hidden = true;
        for (let option of time.options) { option.textContent = option.value || "Select a time"; option.disabled = false; }
        date.min = today();
        if (!activity || !day || day < date.min) return;
        show("availability", "Checking available times...");
        try {
            if (plan !== "Pay-As-You-Go") {
                let bill = await getDocFromServer(paymentRef(day.slice(0,7)));
                if (current !== revision) return;
                if (!bill.exists() || bill.data().plan !== plan) {
                    show("availability", "Pay your membership for " + day.slice(0,7) + " before booking.", true);
                    el("membershipPay").href = "payment.html?month=" + day.slice(0,7);
                    el("membershipPay").hidden = false; return;
                }
            }
            let q = quota(plan, activity, day);
            if (q && count(await getDocFromServer(usageRef(q.id))) >= q.limit) {
                if (current === revision) show("availability", "You have reached your monthly membership limit for this service.", true);
                return;
            }
            let options = Array.from(time.options).filter(option => option.value);
            let results = await Promise.all(options.map(async option => {
                let id = slotId(activity, day, option.value);
                let slot = await getDocFromServer(doc(db, "slotsV4", id));
                let own = await getDocFromServer(appointmentRef(id));
                return { option, count: count(slot), own: own.exists() };
            }));
            if (current !== revision) return;
            let available = 0;
            for (let result of results) {
                let option = result.option;
                if (result.own) { option.disabled = true; option.textContent += " (Already booked by you)"; }
                else if (result.count >= capacity(activity)) { option.disabled = true; option.textContent += " (Booked)"; }
                else if (consultations.includes(activity) && option.value === "09:00 AM" && plan !== "Premium") { option.disabled = true; option.textContent += " (Premium priority)"; }
                else { available++; if (groups.includes(activity)) option.textContent += " (" + (capacity(activity) - result.count) + " places left)"; }
            }
            time.disabled = available === 0;
            show("availability", available ? "Choose an available time." + (plan === "Premium" && activity === "Stress Management" ? " Your 10% demo discount applies." : "") : "No available times for this date.");
        } catch (error) { if (current === revision) show("availability", errorText(error), true); console.error(error); }
    }
    service.addEventListener("change", updateTimes);
    date.addEventListener("change", updateTimes);
    time.addEventListener("change", () => { button.disabled = !time.value; });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        let activity = service.value, day = date.value, selected = time.value;
        if (!activity || !day || !selected || day < today()) { show("bookingMessage", "Choose a valid service, date and time.", true); return; }
        if ((activity === "Monthly Wellbeing Check" && plan !== "Premium") || (consultations.includes(activity) && selected === "09:00 AM" && plan !== "Premium")) { show("bookingMessage", "This appointment is reserved for Premium members.", true); return; }
        let id = slotId(activity, day, selected);
        let slot = doc(db, "slotsV4", id), appointment = appointmentRef(id);
        let q = quota(plan, activity, day), discount = plan === "Premium" && activity === "Stress Management" ? 10 : 0;
        service.disabled = date.disabled = time.disabled = button.disabled = true;
        try {
            await runTransaction(db, async transaction => {
                let slotData = await transaction.get(slot);
                let own = await transaction.get(appointment);
                let used = q ? count(await transaction.get(usageRef(q.id))) : 0;
                if (plan !== "Pay-As-You-Go") {
                    let bill = await transaction.get(paymentRef(day.slice(0,7)));
                    if (!bill.exists() || bill.data().plan !== plan) throw new Error("Membership payment required.");
                }
                if (own.exists()) throw new Error("You have already booked this session.");
                if (count(slotData) >= capacity(activity)) throw new Error("This session is fully booked.");
                if (q && used >= q.limit) throw new Error("Your monthly membership limit has been reached.");
                transaction.set(appointment, { activity, day, time: selected, plan, discount, amount: bookingPrice(plan, activity) });
                transaction.set(slot, { activity, day, time: selected, count: count(slotData) + 1, lastUid: auth.currentUser.uid });
                if (q) transaction.set(usageRef(q.id), { count: used + 1, lastSlot: id });
            });
            show("bookingMessage", "Booking confirmed. Simulated payment: " + money(bookingPrice(plan, activity)) + " | " + activity + " on " + day + " at " + selected + (discount ? " | " + discount + "% demo workshop discount." : "."));
            form.reset();
        } catch (error) { show("bookingMessage", error.code ? errorText(error) : error.message, true); console.error(error); }
        service.disabled = date.disabled = false;
        await updateTimes();
    });
}

async function contact() {
    let form = el("contactForm"), button = form.querySelector("button");
    let subject = new URLSearchParams(location.search).get("subject");
    if (Array.from(el("subject").options).some(option => option.value === subject)) el("subject").value = subject;
    if (!auth.currentUser) await signInAnonymously(auth);
    button.disabled = false;
    form.addEventListener("submit", async event => {
        event.preventDefault();
        button.disabled = true;
        try {
            await addDoc(collection(db, "enquiriesV4"), {
                name: el("contactName").value.trim(), email: el("contactEmail").value.trim().toLowerCase(),
                subject: el("subject").value, message: el("message").value.trim(), uid: auth.currentUser.uid
            });
            show("contactMessage", "Your demo enquiry has been saved for staff review. No email has been sent.");
            form.reset();
        } catch (error) { show("contactMessage", errorText(error), true); console.error(error); }
        button.disabled = false;
    });
}

async function start() {
    try {
        await auth.authStateReady();
        if (el("registerForm")) registration();
        if (el("loginForm")) login();
        if (el("accountContent")) await account();
        if (el("bookingForm")) await booking();
        if (el("contactForm")) await contact();
    } catch (error) {
        let status = el("status") || el("bookingMessage") || el("contactMessage");
        if (status) show(status.id, errorText(error), true);
        console.error(error);
    }
}
start();
export { auth, db, el, show, member, today, profileRef, count, quota, errorText, money, planPrices, servicePrices, paymentRef };
