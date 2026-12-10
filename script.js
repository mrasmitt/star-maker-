import { supabase, isSupabaseConfigured } from "./supabaseClient.js";

(() => {
  "use strict";

  /* =========================================================
     1. Scroll-Driven Background Frame Animation (180 Frames)
     ========================================================= */
  const TOTAL_FRAMES = 180;
  const FRAME_DIR = "frames";
  const FRAME_PREFIX = "frame_";
  const FRAME_EXT = ".jpg";
  const DAMPING = 14;
  const CONCURRENT_PRELOADS = 8;

  const canvas = document.getElementById("frame-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** @type {(HTMLImageElement | null)[]} */
  const frames = new Array(TOTAL_FRAMES).fill(null);
  /** @type {boolean[]} */
  const loaded = new Array(TOTAL_FRAMES).fill(false);

  let canvasWidth = 0;
  let canvasHeight = 0;
  let targetProgress = 0;
  let currentProgress = 0;
  let lastRenderedIndex = -1;
  let lastTimestamp = 0;
  let rafId = null;

  function frameSrc(index) {
    const num = String(index + 1).padStart(6, "0");
    return `${FRAME_DIR}/${FRAME_PREFIX}${num}${FRAME_EXT}`;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function getScrollProgress() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollable <= 0) return 0;
    return clamp(window.scrollY / scrollable, 0, 1);
  }

  function progressToIndex(progress) {
    return clamp(Math.round(progress * (TOTAL_FRAMES - 1)), 0, TOTAL_FRAMES - 1);
  }

  function findClosestLoadedFrame(desiredIndex) {
    if (loaded[desiredIndex]) return desiredIndex;
    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const backward = desiredIndex - offset;
      if (backward >= 0 && loaded[backward]) return backward;
      const forward = desiredIndex + offset;
      if (forward < TOTAL_FRAMES && loaded[forward]) return forward;
    }
    return -1;
  }

  function renderFrame(desiredIndex) {
    const drawIndex = findClosestLoadedFrame(desiredIndex);
    if (drawIndex === -1 || drawIndex === lastRenderedIndex) return;

    const img = frames[drawIndex];
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const scale = Math.min(canvasWidth / img.naturalWidth, canvasHeight / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = (canvasWidth - dw) * 0.5;
    const dy = (canvasHeight - dh) * 0.5;

    ctx.fillStyle = "#050505";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.drawImage(img, dx, dy, dw, dh);

    lastRenderedIndex = drawIndex;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;

    canvasWidth = Math.max(1, Math.floor(width * dpr));
    canvasHeight = Math.max(1, Math.floor(height * dpr));

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    lastRenderedIndex = -1;
    renderFrame(progressToIndex(currentProgress));
  }

  function tick(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.1);
    lastTimestamp = timestamp;

    if (prefersReducedMotion) {
      currentProgress = targetProgress;
    } else {
      const alpha = 1 - Math.exp(-DAMPING * dt);
      currentProgress += (targetProgress - currentProgress) * alpha;
      if (Math.abs(targetProgress - currentProgress) < 0.0001) {
        currentProgress = targetProgress;
      }
    }

    renderFrame(progressToIndex(currentProgress));

    if (Math.abs(targetProgress - currentProgress) > 0.0001) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      rafId = null;
      lastTimestamp = 0;
    }
  }

  function onScroll() {
    targetProgress = getScrollProgress();
    if (rafId === null) {
      lastTimestamp = 0;
      rafId = window.requestAnimationFrame(tick);
    }
    updateActiveNav();
  }

  function loadSingleFrame(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      if (index === 0) img.fetchPriority = "high";

      const markReady = () => {
        frames[index] = img;
        loaded[index] = true;
        const desired = progressToIndex(currentProgress);
        const closerThanCurrent =
          lastRenderedIndex === -1 ||
          Math.abs(index - desired) < Math.abs(lastRenderedIndex - desired);
        if (closerThanCurrent) {
          lastRenderedIndex = -1;
          renderFrame(desired);
        }
        resolve();
      };

      img.onload = () => {
        if (typeof img.decode === "function") {
          img.decode().then(markReady).catch(markReady);
        } else {
          markReady();
        }
      };

      img.onerror = () => resolve();
      img.src = frameSrc(index);
    });
  }

  async function preloadFrames() {
    await loadSingleFrame(0);

    const priorityOrder = [];
    const seen = new Set([0]);
    for (let step = 16; step >= 1; step = Math.floor(step / 2)) {
      for (let i = 0; i < TOTAL_FRAMES; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          priorityOrder.push(i);
        }
      }
    }

    let cursor = 0;
    async function worker() {
      while (cursor < priorityOrder.length) {
        const idx = priorityOrder[cursor++];
        await loadSingleFrame(idx);
      }
    }

    const workers = [];
    for (let w = 0; w < CONCURRENT_PRELOADS; w++) {
      workers.push(worker());
    }
    await Promise.all(workers);
  }

  /* =========================================================
     2. Coaching UI Interactions
     ========================================================= */
  const navToggle = document.getElementById("nav-toggle");
  const navLinksList = document.getElementById("nav-links");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const sections = Array.from(document.querySelectorAll("main section[id]"));

  function updateActiveNav() {
    const scrollPos = window.scrollY + 180;
    let currentId = sections[0]?.id || "home";
    for (const section of sections) {
      if (scrollPos >= section.offsetTop) {
        currentId = section.id;
      }
    }
    for (const link of navLinks) {
      const targetId = link.getAttribute("href")?.slice(1);
      link.classList.toggle("active", targetId === currentId);
    }
  }

  if (navToggle && navLinksList) {
    navToggle.addEventListener("click", () => {
      const open = navLinksList.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", String(open));
    });

    for (const link of navLinks) {
      link.addEventListener("click", () => {
        navLinksList.classList.remove("open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    }
  }

  // Typing role animation
  const typingEl = document.getElementById("typing-role");
  const roles = [
    "Physics & Science",
    "CBSE & BSEB Boards",
    "NEET & JEE Foundation",
    "3D Visual Learning"
  ];
  let roleIndex = 0;
  let charIndex = roles[0].length;
  let deleting = true;

  function stepTyping() {
    if (!typingEl || prefersReducedMotion) return;
    const word = roles[roleIndex];

    if (deleting) {
      charIndex--;
      typingEl.textContent = word.slice(0, charIndex);
      if (charIndex === 0) {
        deleting = false;
        roleIndex = (roleIndex + 1) % roles.length;
        window.setTimeout(stepTyping, 320);
        return;
      }
      window.setTimeout(stepTyping, 50);
    } else {
      charIndex++;
      typingEl.textContent = word.slice(0, charIndex);
      if (charIndex === word.length) {
        deleting = true;
        window.setTimeout(stepTyping, 1600);
        return;
      }
      window.setTimeout(stepTyping, 85);
    }
  }

  // Scroll reveal
  const revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !prefersReducedMotion) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  // Batch details modal (event delegation so dynamic Supabase courses work seamlessly)
  const courseModal = document.getElementById("course-modal");
  const modalClose = document.getElementById("modal-close");
  const modalEnroll = document.getElementById("modal-enroll");
  const modalTitle = document.getElementById("modal-title");
  const modalMeta = document.getElementById("modal-meta");
  const modalDesc = document.getElementById("modal-desc");

  function openCourseModal(btn) {
    if (!courseModal) return;
    modalTitle.textContent = btn.getAttribute("data-course-title") || "";
    modalMeta.textContent = btn.getAttribute("data-course-meta") || "";
    const tplId = btn.getAttribute("data-course-template");
    const tpl = tplId ? document.getElementById(tplId) : null;

    if (tpl) {
      modalDesc.innerHTML = "";
      modalDesc.appendChild(tpl.content.cloneNode(true));
    } else {
      modalDesc.textContent = btn.getAttribute("data-course-desc") || "";
    }
    courseModal.hidden = false;
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".cert-link");
    if (btn) openCourseModal(btn);
  });

  if (modalClose && courseModal) {
    modalClose.addEventListener("click", () => {
      courseModal.hidden = true;
    });
    courseModal.addEventListener("click", (e) => {
      if (e.target === courseModal) courseModal.hidden = true;
    });
  }

  if (modalEnroll && courseModal) {
    modalEnroll.addEventListener("click", () => {
      courseModal.hidden = true;
    });
  }

  // FAQ accordion
  document.querySelectorAll(".faq-question").forEach((btn) => {
    btn.addEventListener("click", () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      const answer = btn.nextElementSibling;
      btn.setAttribute("aria-expanded", String(!expanded));
      if (answer) answer.hidden = expanded;
    });
  });

  /* =========================================================
     3. Supabase Validation, Form Submissions & Dynamic Content
     ========================================================= */
  function isValidPhone(phone) {
    const digits = phone.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 13;
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function setFormStatus(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.classList.remove("is-success", "is-error");
    if (type) el.classList.add(type === "success" ? "is-success" : "is-error");
  }

  function setSubmitState(form, loading, loadingLabel, defaultLabel) {
    const btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = loading;
    btn.textContent = loading ? loadingLabel : defaultLabel;
  }

  function escapeHTML(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // 3A. Student Enquiry Form -> public.student_enquiries
  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  if (contactForm && formStatus) {
    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = contactForm.name?.value.trim() || "";
      const phone = contactForm.phone?.value.trim() || "";
      const classTrack = contactForm.classTrack?.value.trim() || "";
      const school = contactForm.school?.value.trim() || "";
      const address = contactForm.address?.value.trim() || "";
      const message = contactForm.message?.value.trim() || "";

      if (name.length < 2) {
        return setFormStatus(formStatus, "Please enter a valid student or parent name.", "error");
      }
      if (!isValidPhone(phone)) {
        return setFormStatus(formStatus, "Please enter a valid 10-digit phone number.", "error");
      }
      if (!classTrack) {
        return setFormStatus(formStatus, "Please select a class or track.", "error");
      }
      if (address.length < 3) {
        return setFormStatus(formStatus, "Please enter your address.", "error");
      }
      if (!isSupabaseConfigured) {
        return setFormStatus(
          formStatus,
          "Backend not configured yet (.env missing). Please call +91 70911 08749 directly.",
          "error"
        );
      }

      setSubmitState(contactForm, true, "Submitting...", "Submit Enquiry");
      setFormStatus(formStatus, "", null);

      const { error } = await supabase.from("student_enquiries").insert([
        {
          name,
          phone,
          class_track: classTrack,
          school: school || null,
          address,
          message: message || null
        }
      ]);

      setSubmitState(contactForm, false, "Submitting...", "Submit Enquiry");

      if (error) {
        return setFormStatus(
          formStatus,
          "Could not submit enquiry right now. Please try again or call +91 70911 08749.",
          "error"
        );
      }

      setFormStatus(
        formStatus,
        "Thank you! Your enquiry has been saved. Our team will contact you shortly.",
        "success"
      );
      contactForm.reset();
    });
  }

  // 3B. Student Registration Form -> public.admission_applications
  const registrationForm = document.getElementById("registration-form");
  const regStatus = document.getElementById("reg-status");
  if (registrationForm && regStatus) {
    registrationForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const studentName = registrationForm.studentName?.value.trim() || "";
      const dob = registrationForm.dob?.value.trim() || "";
      const gender = registrationForm.gender?.value.trim() || "";
      const studentPhone = registrationForm.studentPhone?.value.trim() || "";
      const fatherName = registrationForm.fatherName?.value.trim() || "";
      const motherName = registrationForm.motherName?.value.trim() || "";
      const parentPhone = registrationForm.parentPhone?.value.trim() || "";
      const email = registrationForm.email?.value.trim() || "";
      const course = registrationForm.regCourse?.value.trim() || "";
      const board = registrationForm.board?.value.trim() || "";
      const schoolName = registrationForm.schoolName?.value.trim() || "";
      const fullAddress = registrationForm.fullAddress?.value.trim() || "";

      if (studentName.length < 2 || fatherName.length < 2 || motherName.length < 2) {
        return setFormStatus(
          regStatus,
          "Please enter valid student, father, and mother names.",
          "error"
        );
      }
      if (!dob || !gender) {
        return setFormStatus(regStatus, "Please provide Date of Birth and Gender.", "error");
      }
      if (!isValidPhone(parentPhone)) {
        return setFormStatus(regStatus, "Please enter a valid 10-digit parent phone number.", "error");
      }
      if (studentPhone && !isValidPhone(studentPhone)) {
        return setFormStatus(regStatus, "Student phone number must be 10 digits.", "error");
      }
      if (email && !isValidEmail(email)) {
        return setFormStatus(regStatus, "Please enter a valid email address.", "error");
      }
      if (!course || !board || schoolName.length < 2 || fullAddress.length < 5) {
        return setFormStatus(
          regStatus,
          "Please complete course, board, school name, and full address.",
          "error"
        );
      }
      if (!isSupabaseConfigured) {
        return setFormStatus(
          regStatus,
          "Backend not configured yet (.env missing). Please call +91 70911 08749 directly.",
          "error"
        );
      }

      setSubmitState(registrationForm, true, "Submitting...", "Submit Registration");
      setFormStatus(regStatus, "", null);

      const { error } = await supabase.from("admission_applications").insert([
        {
          student_name: studentName,
          dob,
          gender,
          student_phone: studentPhone || null,
          father_name: fatherName,
          mother_name: motherName,
          parent_phone: parentPhone,
          email: email || null,
          course,
          board,
          school_name: schoolName,
          full_address: fullAddress
        }
      ]);

      setSubmitState(registrationForm, false, "Submitting...", "Submit Registration");

      if (error) {
        return setFormStatus(
          regStatus,
          "Registration failed to save. Please check your details or call +91 70911 08749.",
          "error"
        );
      }

      setFormStatus(
        regStatus,
        `Registration submitted for ${studentName}! Please contact +91 70911 08749 for next steps.`,
        "success"
      );
      registrationForm.reset();
    });
  }

  // 3C. Direct Contact Message Form -> public.contact_messages
  const directContactForm = document.getElementById("direct-contact-form");
  const directContactStatus = document.getElementById("direct-contact-status");
  if (directContactForm && directContactStatus) {
    directContactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = directContactForm.contactName?.value.trim() || "";
      const contactInfo = directContactForm.contactInfo?.value.trim() || "";
      const subject = directContactForm.contactSubject?.value.trim() || "";
      const message = directContactForm.contactMessage?.value.trim() || "";

      if (name.length < 2) {
        return setFormStatus(directContactStatus, "Please enter your full name.", "error");
      }
      if (contactInfo.length < 5 || (!isValidPhone(contactInfo) && !isValidEmail(contactInfo))) {
        return setFormStatus(
          directContactStatus,
          "Please enter a valid phone number or email address.",
          "error"
        );
      }
      if (message.length < 5) {
        return setFormStatus(directContactStatus, "Please write a brief message.", "error");
      }
      if (!isSupabaseConfigured) {
        return setFormStatus(
          directContactStatus,
          "Backend not configured yet (.env missing). Please call +91 70911 08749 directly.",
          "error"
        );
      }

      setSubmitState(directContactForm, true, "Sending...", "Send Message");
      setFormStatus(directContactStatus, "", null);

      const { error } = await supabase.from("contact_messages").insert([
        {
          name,
          contact_info: contactInfo,
          subject: subject || null,
          message
        }
      ]);

      setSubmitState(directContactForm, false, "Sending...", "Send Message");

      if (error) {
        return setFormStatus(
          directContactStatus,
          "Unable to send message right now. Please call +91 70911 08749.",
          "error"
        );
      }

      setFormStatus(directContactStatus, "Message sent! We will get back to you soon.", "success");
      directContactForm.reset();
    });
  }

  // 3D. Load Active Courses & Notices from Supabase (graceful fallback if unconfigured)
  async function loadDynamicCoursesAndNotices() {
    if (!isSupabaseConfigured) return;

    const coursesGrid = document.getElementById("courses-grid");
    if (coursesGrid) {
      const { data: coursesData, error: coursesError } = await supabase
        .from("courses")
        .select("title, badge, subtitle, tags, modal_meta, template_id")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });

      if (!coursesError && Array.isArray(coursesData) && coursesData.length > 0) {
        coursesGrid.innerHTML = coursesData
          .map((c) => {
            const tagsHTML = (c.tags || [])
              .map((t) => `<span class="tag">${escapeHTML(t)}</span>`)
              .join("");
            const tplAttr = c.template_id
              ? `data-course-template="${escapeHTML(c.template_id)}"`
              : `data-course-desc="${escapeHTML(c.subtitle)}"`;
            return `
              <article class="glass-card cert-card reveal is-visible">
                <div class="cert-top">
                  <h3>${escapeHTML(c.title)}</h3>
                  <span class="cert-year">${escapeHTML(c.badge)}</span>
                </div>
                <p class="cert-issuer">${escapeHTML(c.subtitle)}</p>
                <div class="tag-row">${tagsHTML}</div>
                <button
                  class="cert-link"
                  data-course-title="${escapeHTML(c.title)} (${escapeHTML(c.badge)})"
                  data-course-meta="${escapeHTML(c.modal_meta)}"
                  ${tplAttr}
                >
                  ⊕ View Batch Details
                </button>
              </article>
            `;
          })
          .join("");
      }
    }

    const noticesSection = document.getElementById("notices");
    const noticesGrid = document.getElementById("notices-grid");
    if (noticesSection && noticesGrid) {
      const { data: noticesData, error: noticesError } = await supabase
        .from("notices")
        .select("title, body, category, published_at")
        .eq("is_active", true)
        .order("published_at", { ascending: false })
        .limit(6);

      if (!noticesError && Array.isArray(noticesData) && noticesData.length > 0) {
        noticesGrid.innerHTML = noticesData
          .map((n) => {
            const dateStr = n.published_at
              ? new Date(n.published_at).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric"
                })
              : "";
            return `
              <article class="glass-card notice-card reveal is-visible">
                <div class="notice-meta">
                  <span class="tag">${escapeHTML(n.category || "Notice")}</span>
                  <span>${escapeHTML(dateStr)}</span>
                </div>
                <h3>${escapeHTML(n.title)}</h3>
                <p class="card-copy">${escapeHTML(n.body)}</p>
              </article>
            `;
          })
          .join("");
        noticesSection.hidden = false;
      }
    }
  }

  loadDynamicCoursesAndNotices();

  // 20 Authentic Student & Parent Reviews
  const reviewsData = [
    { name: "Aarav Kumar", role: "Class 12th (PCM)", stars: "★★★★★", text: "Sandip Sir explains tough Physics derivations with 3D visuals. My numerical confidence improved within two months." },
    { name: "Priya Sharma", role: "Class 10th Board", stars: "★★★★★", text: "Weekly tests and extra doubt classes helped me score 94% in my 10th board exams. Best coaching in Jehanabad!" },
    { name: "Rajesh Verma", role: "Parent • Class 9th", stars: "★★★★★", text: "Teachers here give personal attention to every child and keep parents updated on weekly test performance." },
    { name: "Aditya Raj", role: "JEE Main Foundation", stars: "★★★★★", text: "The chapter-wise modules and PYQ practice sessions are super structured. Really helpful for JEE preparation." },
    { name: "Sneha Kumari", role: "Class 12th (PCB)", stars: "★★★★★", text: "Biology and Physics concepts are taught with practical demos instead of rote learning. Very supportive faculty." },
    { name: "Harsh Vardhan", role: "Class 11th (PCM)", stars: "★★★★★", text: "Earlier I used to fear Mechanics, but Sandip Sir's 3D classroom explanations made every topic crystal clear." },
    { name: "Sunita Devi", role: "Parent • Class 8th", stars: "★★★★★", text: "Very disciplined environment near Shanti Nagar. My son looks forward to his Maths and Science classes." },
    { name: "Kunal Sinha", role: "NEET Foundation", stars: "★★★★★", text: "One-on-one doubt-clearing sessions after class helped me clear all my backlog in Physics and Chemistry." },
    { name: "Riya Kumari", role: "Class 10th Board", stars: "★★★★★", text: "Got complete study material, notes, and regular revision tests. Everything needed for board exams is covered here." },
    { name: "Vivek Yadav", role: "Class 12th (PCM)", stars: "★★★★★", text: "Meeting IITian and Doctor alumni at Star Maker motivated me to aim higher for JEE Advanced." },
    { name: "Anjali Mishra", role: "Class 7th Foundation", stars: "★★★★★", text: "Maths, English, and Science are taught from the basics so even weak students understand easily." },
    { name: "Manoj Prasad", role: "Parent • Class 11th", stars: "★★★★★", text: "Scholarship support for deserving students is a great initiative. Quality education at a fair fee." },
    { name: "Saurabh Singh", role: "JEE Main & Advanced", stars: "★★★★★", text: "Dedicated JEE Advanced classes after Session 2 give serious aspirants the exact edge they need." },
    { name: "Khushi Gupta", role: "Class 9th Foundation", stars: "★★★★★", text: "Practical demonstrations in Science class make learning fun and easy to remember during exams." },
    { name: "Deepak Kumar", role: "Class 12th (PCB)", stars: "★★★★★", text: "Regular chapter tests keep us consistent throughout the year—no last-minute exam panic." },
    { name: "Pooja Ranjan", role: "Parent • Class 10th", stars: "★★★★★", text: "My daughter's confidence in Mathematics and English grew tremendously after joining Star Maker." },
    { name: "Ayush Tiwari", role: "Class 11th (PCB)", stars: "★★★★★", text: "Great mentorship from Sandip Sir. Teachers never move forward until every student's doubt is solved." },
    { name: "Nandini Jha", role: "Class 6th Foundation", stars: "★★★★★", text: "Friendly teachers, clean classrooms, and regular homework checking help us stay on track every day." },
    { name: "Gaurav Pandey", role: "NEET Preparation", stars: "★★★★★", text: "Speed and accuracy drills for NEET Physics helped me solve questions much faster in mock tests." },
    { name: "Simran Patel", role: "Class 10th Board", stars: "★★★★★", text: "Truly Star Maker Coaching Centre turns students' dreams into reality with discipline and care." }
  ];

  function createReviewCardHTML(rev) {
    return `
      <article class="glass-card review-card">
        <div class="review-head">
          <span class="review-name">${rev.name}</span>
          <span class="review-stars" aria-label="5 out of 5 stars">${rev.stars}</span>
        </div>
        <span class="review-role">${rev.role}</span>
        <p class="review-text">"${rev.text}"</p>
      </article>
    `;
  }

  const track1 = document.getElementById("reviews-track-1");
  const track2 = document.getElementById("reviews-track-2");
  if (track1 && track2) {
    const firstHalf = reviewsData.slice(0, 10).map(createReviewCardHTML).join("");
    const secondHalf = reviewsData.slice(10, 20).map(createReviewCardHTML).join("");
    track1.innerHTML = firstHalf + firstHalf;
    track2.innerHTML = secondHalf + secondHalf;
  }

  const toggleAllReviewsBtn = document.getElementById("toggle-all-reviews");
  const allReviewsGrid = document.getElementById("all-reviews-grid");
  if (toggleAllReviewsBtn && allReviewsGrid) {
    toggleAllReviewsBtn.addEventListener("click", () => {
      const isHidden = allReviewsGrid.hidden;
      if (isHidden && !allReviewsGrid.hasChildNodes()) {
        allReviewsGrid.innerHTML = reviewsData.map(createReviewCardHTML).join("");
      }
      allReviewsGrid.hidden = !isHidden;
      toggleAllReviewsBtn.textContent = isHidden ? "Hide All 20 Reviews" : "View All 20 Reviews";
    });
  }

  // 5-Second Auto-Scrolling Carousels (Instagram & YouTube on social.html)
  document.querySelectorAll(".carousel-shell").forEach((shell) => {
    const track = shell.querySelector(".carousel-track");
    const slides = Array.from(shell.querySelectorAll(".carousel-slide"));
    const dotsWrap = shell.querySelector(".carousel-dots");
    const prevBtn = shell.querySelector('[data-dir="prev"]');
    const nextBtn = shell.querySelector('[data-dir="next"]');
    if (!track || slides.length === 0) return;

    let current = 0;
    let timerId = null;

    const dots = slides.map((_, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `carousel-dot${idx === 0 ? " active" : ""}`;
      dot.setAttribute("aria-label", `Go to slide ${idx + 1}`);
      dot.addEventListener("click", () => {
        goTo(idx);
        restartTimer();
      });
      if (dotsWrap) dotsWrap.appendChild(dot);
      return dot;
    });

    function goTo(index) {
      current = (index + slides.length) % slides.length;
      track.style.transform = `translateX(-${current * 100}%)`;
      dots.forEach((d, i) => d.classList.toggle("active", i === current));
    }

    function startTimer() {
      if (prefersReducedMotion) return;
      timerId = window.setInterval(() => goTo(current + 1), 5000);
    }

    function restartTimer() {
      if (timerId) window.clearInterval(timerId);
      startTimer();
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        goTo(current - 1);
        restartTimer();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        goTo(current + 1);
        restartTimer();
      });
    }

    shell.addEventListener("mouseenter", () => {
      if (timerId) window.clearInterval(timerId);
    });
    shell.addEventListener("mouseleave", restartTimer);

    startTimer();
  });

  // 3-Second Auto-Rotating Media Slider in About Us
  const aboutSlider = document.getElementById("about-media-slider");
  if (aboutSlider && !prefersReducedMotion) {
    const aboutSlides = Array.from(aboutSlider.querySelectorAll(".about-slide"));
    let aboutIdx = 0;
    if (aboutSlides.length > 1) {
      window.setInterval(() => {
        aboutSlides[aboutIdx].classList.remove("is-active");
        aboutIdx = (aboutIdx + 1) % aboutSlides.length;
        aboutSlides[aboutIdx].classList.add("is-active");
      }, 3000);
    }
  }

  /* =========================================================
     4. Figma Multiplayer Live Design Mode (Non-Blocking Overlay)
     ========================================================= */
  function initFigmaLiveDesignMode() {
    const COLLABORATORS = [
      { name: "Sandip Sir", color: "#0d99ff" },
      { name: "Aarav", color: "#f97316" },
      { name: "Priya", color: "#ec4899" },
      { name: "Rohan", color: "#10b981" },
      { name: "Sneha", color: "#a855f7" },
      { name: "Aditya", color: "#eab308" },
      { name: "Khushi", color: "#06b6d4" },
      { name: "Kunal", color: "#ef4444" },
      { name: "Riya", color: "#6366f1" },
      { name: "Harsh", color: "#14b8a6" }
    ];

    const TARGET_SELECTOR = [
      "h1",
      "h2",
      "h3",
      ".glass-card",
      ".btn-primary",
      ".btn-secondary",
      ".btn-hire",
      ".nav-link",
      ".portrait-ring",
      ".about-director-card",
      ".logo-showcase",
      ".tech-item",
      ".review-card",
      ".stat-item",
      ".hero-live-badge"
    ].join(", ");

    const HOVER_SELECTOR = [
      "h1",
      "h2",
      "h3",
      "h4",
      "p",
      "a",
      "button",
      "input",
      "select",
      "textarea",
      "img",
      "video",
      ".glass-card",
      ".stat-item",
      ".tag",
      ".hero-live-badge",
      ".portrait-ring",
      ".about-director-card",
      ".logo-showcase"
    ].join(", ");

    const overlay = document.createElement("div");
    overlay.id = "figma-overlay";
    overlay.className = "figma-overlay";
    overlay.setAttribute("aria-hidden", "true");

    const guideX = document.createElement("div");
    guideX.className = "figma-guide-x";
    const guideY = document.createElement("div");
    guideY.className = "figma-guide-y";

    const hoverBox = document.createElement("div");
    hoverBox.className = "figma-hover-box";
    hoverBox.innerHTML = `
      <span class="figma-handle figma-handle-tl"></span>
      <span class="figma-handle figma-handle-tr"></span>
      <span class="figma-handle figma-handle-bl"></span>
      <span class="figma-handle figma-handle-br"></span>
      <span class="figma-dim-badge">0 × 0</span>
    `;
    const dimBadge = hoverBox.querySelector(".figma-dim-badge");

    overlay.appendChild(guideX);
    overlay.appendChild(guideY);
    overlay.appendChild(hoverBox);
    document.body.appendChild(overlay);

    const toggleBtn = document.createElement("button");
    toggleBtn.id = "figma-toggle-btn";
    toggleBtn.type = "button";
    toggleBtn.className = "figma-toggle-btn";
    toggleBtn.setAttribute("aria-pressed", "true");
    toggleBtn.innerHTML = `<span class="figma-toggle-dot" aria-hidden="true"></span><span class="figma-toggle-text">Live Design: ON</span>`;
    document.body.appendChild(toggleBtn);
    const toggleText = toggleBtn.querySelector(".figma-toggle-text");

    let enabled = true;
    let autoStopTimer = null;

    const bots = [];
    let botTimers = [];

    function desiredBotCount() {
      return window.innerWidth <= 767 ? 6 : 10;
    }

    function getVisibleTargets() {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      return Array.from(document.querySelectorAll(TARGET_SELECTOR)).filter((el) => {
        if (el.closest("#figma-overlay") || el.closest("#figma-toggle-btn") || el.hidden) return false;
        const r = el.getBoundingClientRect();
        return r.width > 12 && r.height > 12 && r.bottom > 20 && r.top < vh - 20 && r.right > 10 && r.left < vw - 10;
      });
    }

    function moveBot(bot) {
      if (!enabled) return;
      const targets = getVisibleTargets();
      if (targets.length === 0) {
        const rx = Math.round(Math.random() * Math.max(100, window.innerWidth - 120) + 40);
        const ry = Math.round(Math.random() * Math.max(100, window.innerHeight - 120) + 60);
        bot.cursor.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
        bot.box.classList.remove("is-visible");
        return;
      }

      const el = targets[Math.floor(Math.random() * targets.length)];
      const r = el.getBoundingClientRect();
      const x = Math.round(r.left + r.width * (0.25 + Math.random() * 0.5));
      const y = Math.round(r.top + r.height * (0.25 + Math.random() * 0.5));

      bot.cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;

      window.setTimeout(() => {
        if (!enabled) return;
        const fresh = el.getBoundingClientRect();
        if (fresh.bottom > 0 && fresh.top < window.innerHeight && fresh.width > 0) {
          bot.box.style.transform = `translate3d(${Math.round(fresh.left)}px, ${Math.round(fresh.top)}px, 0)`;
          bot.box.style.width = `${Math.round(fresh.width)}px`;
          bot.box.style.height = `${Math.round(fresh.height)}px`;
          bot.box.classList.add("is-visible");
        }
      }, 900);
    }

    function clearBots() {
      botTimers.forEach((id) => window.clearInterval(id));
      botTimers = [];
      bots.forEach((b) => {
        b.cursor.remove();
        b.box.remove();
      });
      bots.length = 0;
    }

    function spawnBots() {
      clearBots();
      if (!enabled || prefersReducedMotion) return;

      const count = desiredBotCount();
      for (let i = 0; i < count; i++) {
        const user = COLLABORATORS[i % COLLABORATORS.length];
        const cursor = document.createElement("div");
        cursor.className = "figma-cursor";
        const startX = Math.round(Math.random() * Math.max(80, window.innerWidth - 100) + 30);
        const startY = Math.round(Math.random() * Math.max(80, window.innerHeight - 100) + 50);
        cursor.style.transform = `translate3d(${startX}px, ${startY}px, 0)`;
        cursor.innerHTML = `
          <svg class="figma-cursor-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5.5 3.2L19.2 10.6L12.7 12.6L9.7 18.8L5.5 3.2Z" fill="${user.color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
          </svg>
          <span class="figma-cursor-label" style="background:${user.color}">${user.name}</span>
        `;

        const box = document.createElement("div");
        box.className = "figma-bot-box";
        box.style.borderColor = user.color;

        overlay.appendChild(box);
        overlay.appendChild(cursor);

        const bot = { cursor, box };
        bots.push(bot);

        const initialDelay = 300 + i * 240;
        window.setTimeout(() => moveBot(bot), initialDelay);
        const interval = 2600 + Math.floor(Math.random() * 1800);
        botTimers.push(window.setInterval(() => moveBot(bot), interval));
      }
    }

    // Real mouse hover inspector + red alignment crosshairs
    let lastMouseX = -1;
    let lastMouseY = -1;
    let hoverRaf = null;

    function hideHoverInspector() {
      hoverBox.classList.remove("is-visible");
      guideX.classList.remove("is-visible");
      guideY.classList.remove("is-visible");
    }

    function updateHoverInspector() {
      hoverRaf = null;
      if (!enabled || lastMouseX < 0 || lastMouseY < 0) {
        hideHoverInspector();
        return;
      }

      const raw = document.elementFromPoint(lastMouseX, lastMouseY);
      if (
        !raw ||
        raw === document.documentElement ||
        raw === document.body ||
        raw.closest("#figma-toggle-btn") ||
        raw.closest("#figma-overlay") ||
        raw.closest(".bg-animation")
      ) {
        hideHoverInspector();
        return;
      }

      const target = raw.closest(HOVER_SELECTOR) || raw;
      const r = target.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) {
        hideHoverInspector();
        return;
      }

      const left = Math.round(r.left);
      const top = Math.round(r.top);
      const w = Math.round(r.width);
      const h = Math.round(r.height);

      hoverBox.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      hoverBox.style.width = `${w}px`;
      hoverBox.style.height = `${h}px`;
      dimBadge.textContent = `${w} × ${h}`;
      dimBadge.classList.toggle("is-top", r.bottom + 28 > window.innerHeight);
      hoverBox.classList.add("is-visible");

      const centerY = Math.round(r.top + r.height * 0.5);
      const centerX = Math.round(r.left + r.width * 0.5);
      guideX.style.top = `${centerY}px`;
      guideY.style.left = `${centerX}px`;
      guideX.classList.add("is-visible");
      guideY.classList.add("is-visible");
    }

    function scheduleHoverUpdate() {
      if (hoverRaf === null) {
        hoverRaf = window.requestAnimationFrame(updateHoverInspector);
      }
    }

    window.addEventListener(
      "mousemove",
      (e) => {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (enabled) scheduleHoverUpdate();
      },
      { passive: true }
    );

    document.addEventListener("mouseleave", hideHoverInspector);

    window.addEventListener(
      "scroll",
      () => {
        if (enabled && lastMouseX >= 0) scheduleHoverUpdate();
      },
      { passive: true }
    );

    let lastBotTargetCount = desiredBotCount();
    window.addEventListener(
      "resize",
      () => {
        if (!enabled) return;
        const nextCount = desiredBotCount();
        if (nextCount !== lastBotTargetCount) {
          lastBotTargetCount = nextCount;
          spawnBots();
        }
        if (lastMouseX >= 0) scheduleHoverUpdate();
      },
      { passive: true }
    );

    function applyToggleState() {
      overlay.classList.toggle("is-hidden", !enabled);
      toggleBtn.classList.toggle("is-off", !enabled);
      toggleBtn.setAttribute("aria-pressed", String(enabled));
      if (toggleText) {
        toggleText.textContent = enabled ? "Live Design: ON" : "Live Design: OFF";
      }
      if (enabled) {
        spawnBots();
        if (lastMouseX >= 0) scheduleHoverUpdate();
      } else {
        clearBots();
        hideHoverInspector();
      }
    }

    toggleBtn.addEventListener("click", () => {
      if (autoStopTimer) {
        window.clearTimeout(autoStopTimer);
        autoStopTimer = null;
      }
      enabled = !enabled;
      applyToggleState();
    });

    applyToggleState();

    // Show Live Design Mode only when the website opens (auto-turn off after 6 seconds)
    autoStopTimer = window.setTimeout(() => {
      autoStopTimer = null;
      if (enabled) {
        enabled = false;
        applyToggleState();
      }
    }, 6000);
  }

  initFigmaLiveDesignMode();

  // Initialize
  targetProgress = getScrollProgress();
  currentProgress = targetProgress;
  resizeCanvas();
  updateActiveNav();

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", resizeCanvas, { passive: true });

  preloadFrames();
  window.setTimeout(stepTyping, 1400);
})();
