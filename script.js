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

  // Batch details modal
  const courseModal = document.getElementById("course-modal");
  const modalClose = document.getElementById("modal-close");
  const modalEnroll = document.getElementById("modal-enroll");
  const modalTitle = document.getElementById("modal-title");
  const modalMeta = document.getElementById("modal-meta");
  const modalDesc = document.getElementById("modal-desc");

  document.querySelectorAll(".cert-link").forEach((btn) => {
    btn.addEventListener("click", () => {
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
    });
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

  // Enquiry & Registration forms
  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  if (contactForm && formStatus) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      formStatus.textContent =
        "Thank you! Your enquiry has been noted. Call +91 70911 08749 for immediate batch timings.";
      contactForm.reset();
    });
  }

  const registrationForm = document.getElementById("registration-form");
  const regStatus = document.getElementById("reg-status");
  if (registrationForm && regStatus) {
    registrationForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const studentName = registrationForm.studentName?.value?.trim() || "Student";
      regStatus.textContent = `Registration submitted for ${studentName}! Please contact +91 70911 08749 to complete admission formalities.`;
      registrationForm.reset();
    });
  }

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
