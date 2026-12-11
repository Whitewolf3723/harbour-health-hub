
let bookingForm = document.getElementById("bookingForm");

if (bookingForm) {
    let service = document.getElementById("service");
    let date = document.getElementById("date");
    let time = document.getElementById("time");
    let message = document.getElementById("bookingMessage");

    let today = new Date();
    let year = today.getFullYear();
    let month = String(today.getMonth() + 1).padStart(2, "0");
    let day = String(today.getDate()).padStart(2, "0");

    date.min = year + "-" + month + "-" + day;

    let bookings = JSON.parse(localStorage.getItem("bookings")) || [];

    for (let option of time.options) {
        option.value = option.value;
    }

    function updateTimes() {
        bookings = JSON.parse(localStorage.getItem("bookings")) || [];

        for (let option of time.options) {
            if (option.value !== "") {
                let slot = service.value + date.value + option.value;

                if (bookings.includes(slot)) {
                    option.disabled = true;
                    option.textContent = option.value + " (Booked)";
                }
                else {
                    option.disabled = false;
                    option.textContent = option.value;
                }
            }
        }

        time.value = "";
    }

    service.addEventListener("change", updateTimes);
    date.addEventListener("change", updateTimes);

    bookingForm.addEventListener("submit", function(event) {
        event.preventDefault();

        bookings = JSON.parse(localStorage.getItem("bookings")) || [];

        let slot = service.value + date.value + time.value;

        if (date.value < date.min) {
            message.style.color = "red";
            message.textContent = "Please select a valid date.";
        }
        else if (bookings.includes(slot)) {
            message.style.color = "red";
            message.textContent = "This time is already booked.";
            updateTimes();
        }
        else {
            bookings.push(slot);
            localStorage.setItem("bookings", JSON.stringify(bookings));

            message.style.color = "green";
            message.textContent = "Demo booking confirmed: " + service.value + " on " + date.value + " at " + time.value;

            bookingForm.reset();
            updateTimes();
        }
    });
}

let contactForm = document.getElementById("contactForm");

if (contactForm) {
    contactForm.addEventListener("submit", function(event) {
        event.preventDefault();

        let message = document.getElementById("contactMessage");

        message.style.color = "green";
        message.textContent = "Thank you! Your demo enquiry was submitted successfully.";

        contactForm.reset();
    });
}
