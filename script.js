
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import { getFirestore, doc, getDocFromServer, runTransaction, collection, addDoc } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBXfYaJnTrXpm4lPSRG2M4lktv-d4-y1DE",
    authDomain: "harbour-health-hub.firebaseapp.com",
    projectId: "harbour-health-hub",
    storageBucket: "harbour-health-hub.firebasestorage.app",
    messagingSenderId: "478585391367",
    appId: "1:478585391367:web:1177b300bddb319aac5da2"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let bookingForm = document.getElementById("bookingForm");
let contactForm = document.getElementById("contactForm");

async function start() {
    let button = document.querySelector("form button");
    let message = document.querySelector("form p[role='status']");

    if (!button) return;

    button.disabled = true;

    try {
        await signInAnonymously(auth);
        button.disabled = false;
    } catch (error) {
        message.textContent = "Database connection failed. Please refresh.";
        console.error(error);
        return;
    }

    if (bookingForm) {
        let service = document.getElementById("service");
        let date = document.getElementById("date");
        let time = document.getElementById("time");

        let today = new Date();
        let year = today.getFullYear();
        let month = String(today.getMonth() + 1).padStart(2, "0");
        let day = String(today.getDate()).padStart(2, "0");

        date.min = year + "-" + month + "-" + day;

        for (let option of time.options) {
            option.value = option.value;
        }

        let check = 0;

        async function updateTimes() {
            let currentCheck = ++check;

            time.value = "";
            time.disabled = true;
            button.disabled = true;

            if (!service.value || !date.value) {
                time.disabled = false;
                button.disabled = false;
                return;
            }

            try {
                for (let option of time.options) {
                    if (option.value === "") continue;

                    let id = service.value + "_" + date.value + "_" + option.value;
                    let result = await getDocFromServer(doc(db, "bookings", id));

                    if (currentCheck !== check) return;

                    option.disabled = result.exists();
                    option.textContent = option.value;

                    if (result.exists()) {
                        option.textContent += " (Booked)";
                    }
                }

                time.disabled = false;
                button.disabled = false;

            } catch (error) {
                if (currentCheck !== check) return;

                message.style.color = "red";
                message.textContent = "Unable to check availability. Please refresh.";
                console.error(error);
            }
        }

        service.addEventListener("change", updateTimes);
        date.addEventListener("change", updateTimes);

        bookingForm.addEventListener("submit", async function(event) {
            event.preventDefault();

            if (date.value < date.min) {
                message.style.color = "red";
                message.textContent = "Please select a valid date.";
                return;
            }

            let booking = {
                service: service.value,
                date: date.value,
                time: time.value
            };

            let id = booking.service + "_" + booking.date + "_" + booking.time;
            let reference = doc(db, "bookings", id);

            button.disabled = true;
            service.disabled = true;
            date.disabled = true;
            time.disabled = true;

            try {
                await runTransaction(db, async function(transaction) {
                    let result = await transaction.get(reference);

                    if (result.exists()) {
                        throw new Error("Already booked");
                    }

                    transaction.set(reference, booking);
                });

                message.style.color = "green";
                message.textContent = "Demo booking confirmed: " + booking.service + " on " + booking.date + " at " + booking.time;

                bookingForm.reset();

            } catch (error) {
                message.style.color = "red";

                if (error.message === "Already booked") {
                    message.textContent = "This time is already booked.";
                } else {
                    message.textContent = "Booking failed. Please try again.";
                }

                console.error(error);
            }

            service.disabled = false;
            date.disabled = false;

            await updateTimes();
        });

        await updateTimes();
    }

    if (contactForm) {
        contactForm.addEventListener("submit", async function(event) {
            event.preventDefault();

            button.disabled = true;

            try {
                await addDoc(collection(db, "enquiries"), {
                    subject: document.getElementById("subject").value
                });

                message.style.color = "green";
                message.textContent = "Thank you! Your demo enquiry category has been saved.";

                contactForm.reset();

            } catch (error) {
                message.style.color = "red";
                message.textContent = "Enquiry failed. Please try again.";
                console.error(error);
            }

            button.disabled = false;
        });
    }
}

start();
