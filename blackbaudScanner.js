// blackbaudScanner.js — Scans My Pinecrest / Blackbaud (myschoolapp.com) Progress page
// Cleans up any stray modal backdrops, fetches course grades + category assignments
// via Blackbaud's same-origin API first, with a visible-modal DOM fallback.

(async function scanBlackbaudGrades() {
  const origin = window.location.origin;
  const host = window.location.hostname;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function clean(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function cleanupBackdrops() {
    document.querySelectorAll(".modal-backdrop").forEach((el) => el.remove());
    document.body.classList.remove("modal-open");
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
  }

  function isBlackbaudPage() {
    const html = document.documentElement.innerHTML;
    return (
      host.includes("myschoolapp.com") ||
      host.includes("blackbaud") ||
      html.includes("Blackbaud") ||
      html.includes("myschoolapp") ||
      Boolean(document.querySelector("#site-nav, .bb-page-content, [data-bb-app]"))
    );
  }

  if (!isBlackbaudPage()) {
    return {
      ok: false,
      error: "This tab does not appear to be My Pinecrest / Blackbaud. Open your Blackbaud Progress page and try again."
    };
  }

  // Clean up any leftover backdrops or open modals from previous runs
  cleanupBackdrops();
  document.querySelectorAll(".modal.in, .modal.show, [role='dialog']").forEach((m) => {
    const close = Array.from(m.querySelectorAll("button, a")).find((el) => {
      const t = clean(el.textContent).toLowerCase();
      return t === "close" || el.getAttribute("aria-label") === "Close";
    });
    if (close) close.click();
  });
  await sleep(150);
  cleanupBackdrops();

  // 0. Ensure we are on #studentmyday/progress and click "Show" on Grades if hidden
  if (!window.location.hash.toLowerCase().includes("progress")) {
    const progressTab = Array.from(document.querySelectorAll("a, button, li")).find((el) => {
      const t = clean(el.textContent).toLowerCase();
      return t === "progress" && (el.getAttribute("href") || "").includes("progress");
    });
    if (progressTab) {
      progressTab.click();
    } else {
      window.location.hash = "#studentmyday/progress";
    }
    for (let i = 0; i < 20; i++) {
      await sleep(180);
      const bodyTxt = clean(document.body.textContent).toLowerCase();
      if (bodyTxt.includes("courses") && (bodyTxt.includes("grades:") || bodyTxt.includes("see grade details") || bodyTxt.includes("read course description"))) {
        break;
      }
    }
  }

  // Click "Show" button in Grades: Show | Hide if course grades aren't visible yet
  function getCourseAnchors() {
    return Array.from(document.querySelectorAll("a, button")).filter((el) => {
      const t = clean(el.textContent).toLowerCase();
      return t === "see grade details" || t === "see course details" || t === "read course description";
    });
  }

  const hasVisiblePercent = Array.from(document.querySelectorAll("*")).some((el) => {
    const t = clean(el.textContent);
    return /^\d{1,3}(?:\.\d{1,2})?\s*%$/.test(t) && el.closest("#courses, .courses, [id*='course'], [class*='course'], table, .row");
  });

  if (!hasVisiblePercent || getCourseAnchors().length === 0) {
    const showBtn = Array.from(document.querySelectorAll("button, a, label, span")).find((el) => {
      const t = clean(el.textContent).toLowerCase();
      if (t !== "show") return false;
      const parentTxt = clean(el.parentElement?.parentElement?.textContent || el.parentElement?.textContent || "").toLowerCase();
      return parentTxt.includes("grade") || parentTxt.includes("hide") || parentTxt.includes("course");
    });
    if (showBtn) {
      showBtn.click();
      for (let i = 0; i < 20; i++) {
        await sleep(150);
        if (getCourseAnchors().length > 0) break;
      }
    }
  }

  const gradesMap = new Map();

  function addCourse(course, teacher, grade, url, detailBtn, categories) {
    const cleanCourse = clean(course);
    if (!cleanCourse || cleanCourse.length < 2) return;
    const key = cleanCourse.toLowerCase();
    const existing = gradesMap.get(key);
    if (!existing || (!existing.grade && grade)) {
      gradesMap.set(key, {
        course: cleanCourse,
        teacher: clean(teacher),
        grade,
        url: url || window.location.href,
        detailBtn: detailBtn || null,
        categories: categories || []
      });
    }
  }

  // 1. Find all graded course rows on #studentmyday/progress
  const anchors = getCourseAnchors();

  const seenRows = new Set();
  for (const anchor of anchors) {
    let row = anchor.parentElement;
    while (row && row !== document.body) {
      const txt = row.textContent || "";
      if (
        (txt.includes("Assignments") || txt.includes("Due Today")) &&
        (txt.includes("Read Course Description") || txt.includes("Message"))
      ) {
        break;
      }
      row = row.parentElement;
    }

    if (!row || row === document.body || seenRows.has(row)) continue;
    seenRows.add(row);

    const rowText = row.innerText || row.textContent || "";
    const pctMatch = rowText.match(/(?:^|\n|\s)(\d{1,3}(?:\.\d{1,2})?\s*%)(?:\s|\n|$)/);
    if (!pctMatch) continue;
    const gradeVal = pctMatch[1].replace(/\s+/g, "");

    const titleCandidates = Array.from(row.querySelectorAll("h2, h3, h4, h5, a"));
    let courseName = "";
    let courseUrl = window.location.href;
    for (const c of titleCandidates) {
      const t = clean(c.textContent);
      const lower = t.toLowerCase();
      if (
        !t ||
        t.length < 3 ||
        t.includes("@") ||
        lower === "read course description" ||
        lower === "see grade details" ||
        lower === "see course details" ||
        lower === "message"
      ) {
        continue;
      }
      courseName = t;
      if (c.tagName === "A" && c.href) courseUrl = c.href;
      break;
    }

    if (!courseName) continue;

    let teacherName = "";
    const emailLink = row.querySelector("a[href^='mailto:']");
    if (emailLink) {
      const lines = rowText.split("\n").map((l) => l.trim()).filter(Boolean);
      const emailIdx = lines.findIndex((l) => l.includes("@"));
      if (emailIdx > 0) {
        const prev = lines[emailIdx - 1];
        if (prev && !prev.toLowerCase().includes("grade") && !prev.includes("%")) {
          teacherName = prev;
        }
      }
    }

    const detailBtn = Array.from(row.querySelectorAll("a, button")).find((el) => {
      const t = clean(el.textContent).toLowerCase();
      return t === "see grade details" || t === "see course details";
    });

    addCourse(courseName, teacherName, gradeVal, courseUrl, detailBtn, []);
  }

  const coursesList = Array.from(gradesMap.values());
  if (coursesList.length === 0) {
    return {
      ok: false,
      error: "No graded courses found on this Blackbaud page. Make sure you are on the Progress tab in My Pinecrest, then click Scan Blackbaud Grades."
    };
  }

  // 2. Try Blackbaud's JSON API first for all graded courses (fast, zero modal flashing)
  let apiCourses = [];
  let apiUserId = null;
  try {
    const ctxRes = await fetch(`${origin}/api/webapp/context`, {
      credentials: "include",
      headers: { Accept: "application/json" }
    });
    if (ctxRes.ok) {
      const ctx = await ctxRes.json();
      apiUserId = ctx?.UserInfo?.UserId;
      const schoolYear = ctx?.CurrentSchoolYear?.SchoolYearLabel || "";
      if (apiUserId) {
        const params = new URLSearchParams({
          userId: String(apiUserId),
          schoolYearLabel: schoolYear,
          memberLevel: "3",
          persona: "2"
        });
        const cRes = await fetch(
          `${origin}/api/datadirect/ParentStudentUserCoursesGet?${params.toString()}`,
          { credentials: "include", headers: { Accept: "application/json" } }
        );
        if (cRes.ok) {
          const data = await cRes.json();
          if (Array.isArray(data)) apiCourses = data;
        }
      }
    }
  } catch (_) {
    // Ignore API errors, will use visible-modal fallback
  }

  async function fetchCourseDetailsViaApi(courseName) {
    if (!apiUserId || apiCourses.length === 0) return null;
    const targetLower = clean(courseName).toLowerCase();
    const matched = apiCourses.find((c) => {
      const t = clean(c.coursetitle || c.sectionidentifier || c.CourseTitle || "").toLowerCase();
      return t && (t === targetLower || targetLower.includes(t) || t.includes(targetLower));
    });
    if (!matched) return null;

    const sectionId = matched.leadsectionid || matched.sectionid || matched.SectionId;
    const mpId = matched.markingperiodid || matched.MarkingPeriodId || "";
    if (!sectionId) return null;

    try {
      const url = `${origin}/api/datadirect/GradeBookPerformanceAssignmentStudentList/?sectionId=${encodeURIComponent(sectionId)}&markingPeriodId=${encodeURIComponent(mpId)}&studentUserId=${encodeURIComponent(apiUserId)}`;
      const res = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const rawList = await res.json();
      if (!Array.isArray(rawList) || rawList.length === 0) return null;

      const catMap = new Map();
      for (const item of rawList) {
        const catName = clean(item.AssignmentType || item.assignment_type || item.Category || "Assignments");
        if (!catMap.has(catName)) {
          catMap.set(catName, { name: catName, pct: "", earned: 0, possible: 0, assignments: [] });
        }
        const cat = catMap.get(catName);
        const earned = parseFloat(item.Points ?? item.points ?? item.PointsEarned);
        const possible = parseFloat(item.MaxPoints ?? item.max_points ?? item.PointsPossible);
        if (!Number.isNaN(earned)) cat.earned += earned;
        if (!Number.isNaN(possible)) cat.possible += possible;

        const pct = !Number.isNaN(earned) && !Number.isNaN(possible) && possible > 0
          ? `${Math.round((earned / possible) * 100)}%`
          : clean(item.Grade || "");

        cat.assignments.push({
          title: clean(item.ShortDescription || item.AssignmentName || item.Title || "Assignment"),
          date: clean(item.DateDue || item.DateAssigned || ""),
          earned: Number.isNaN(earned) ? null : earned,
          possible: Number.isNaN(possible) ? null : possible,
          pct
        });
      }

      return Array.from(catMap.values()).map((c) => ({
        ...c,
        pct: c.possible > 0 ? `${Math.round((c.earned / c.possible) * 100)}%` : ""
      }));
    } catch (_) {
      return null;
    }
  }

  // 3. Visible-modal DOM fallback
  function getSearchDocs() {
    const docs = [document];
    for (const ifr of document.querySelectorAll("iframe")) {
      try {
        if (ifr.contentDocument) docs.push(ifr.contentDocument);
      } catch (_) {}
    }
    return docs;
  }

  function isElVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 50 && rect.height > 50;
  }

  function findVisibleModal() {
    for (const doc of getSearchDocs()) {
      const known = Array.from(doc.querySelectorAll(".modal, [role='dialog'], .bb-dialog, .sky-modal, .modal-dialog, .modal-content"));
      for (const d of known) {
        if (!isElVisible(d)) continue;
        const txt = clean(d.textContent).toLowerCase();
        if (txt.includes("grade detail") || txt.includes("assignment type breakdown")) {
          return d;
        }
      }
      let best = null;
      for (const d of doc.querySelectorAll("div, section, article, main")) {
        if (!isElVisible(d)) continue;
        const txt = clean(d.textContent).toLowerCase();
        if (txt.includes("assignment type breakdown") && txt.includes("grade detail") && txt.length < 50000) {
          if (!best || d.textContent.length < best.textContent.length) {
            best = d;
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  async function scrapeVisibleModal(apiStatus) {
    let modal = null;
    for (let i = 0; i < 20; i++) {
      await sleep(120);
      modal = findVisibleModal();
      if (modal) break;
    }
    if (!modal) return { categories: [], debugInfo: `modal not found (api:${apiStatus})` };

    await sleep(250);

    const CATEGORY_WORDS = ["assessment", "classwork", "homework", "participation", "quiz", "test", "exam", "project", "lab"];
    const catSummaries = [];
    const candidates = Array.from(modal.querySelectorAll("*")).filter((el) => {
      const t = clean(el.textContent);
      const lower = t.toLowerCase();
      if (t.length < 4 || t.length > 65) return false;
      if (lower.includes("total points") || lower.includes("breakdown") || t.includes("@") || t.includes("%")) return false;
      const hasSameChild = Array.from(el.children).some((ch) => clean(ch.textContent) === t);
      if (hasSameChild) return false;
      return CATEGORY_WORDS.some((w) => lower.includes(w));
    });

    for (const link of candidates) {
      const catName = clean(link.textContent);
      if (catSummaries.some((c) => c.name === catName)) continue;

      let row = link.parentElement;
      let rowTxt = "";
      while (row && row !== modal) {
        const txt = clean(row.textContent || "");
        if (txt.includes("%") || /points earned/i.test(txt)) {
          rowTxt = txt;
          break;
        }
        row = row.parentElement;
      }

      const pctMatch = rowTxt.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
      const weightMatch = rowTxt.match(/Weight\s*([\d.]+)\s*%/i);
      const ptsMatch = rowTxt.match(/Points earned\s*([\d.]+).*?Points possible\s*([\d.]+)/i);

      catSummaries.push({
        name: catName,
        pct: pctMatch ? `${pctMatch[1]}%` : "",
        weight: weightMatch ? parseFloat(weightMatch[1]) : null,
        earned: ptsMatch ? parseFloat(ptsMatch[1]) : null,
        possible: ptsMatch ? parseFloat(ptsMatch[2]) : null,
        assignments: []
      });
    }

    function triggerClick(el) {
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      if (typeof el.click === "function") el.click();
    }

    function parseAssignmentRows(container, catName) {
      const found = [];
      const rows = Array.from(container.querySelectorAll("tr, [role='row'], .assignment-row, [class*='assignment'], .row, div"));
      for (const mr of rows) {
        const mTxt = clean(mr.textContent);
        if (
          !mTxt ||
          mTxt.length < 6 ||
          mTxt.length > 320 ||
          mTxt.includes("Assignment type breakdown") ||
          mTxt.includes("Current marking period") ||
          mTxt.includes("Status count") ||
          mTxt.includes(catName)
        ) {
          continue;
        }
        if (mr.tagName === "DIV" && mr.querySelectorAll("div").length > 10) continue;

        const scoreMatch = mTxt.match(/([\d.]+)\s*\/\s*([\d.]+)/);
        const itemPct = mTxt.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        const dateMatch = mTxt.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/);

        const noDateTxt = mTxt.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ");
        const nums = Array.from(noDateTxt.matchAll(/(?:^|\s)(\d{1,4}(?:\.\d{1,2})?)(?=\s|$)/g)).map((m) => parseFloat(m[1]));

        let earned = scoreMatch ? parseFloat(scoreMatch[1]) : null;
        let possible = scoreMatch ? parseFloat(scoreMatch[2]) : null;
        if (earned === null && nums.length >= 2) {
          const a = nums[nums.length - 2];
          const b = nums[nums.length - 1];
          if (b > 0 && a <= b * 1.5) {
            earned = a;
            possible = b;
          }
        }

        const hasStatus = /\b(graded|collected|missing|late|exempt|incomplete)\b/i.test(mTxt);
        if (!scoreMatch && !itemPct && earned === null && !(dateMatch && hasStatus)) continue;

        const cells = Array.from(mr.querySelectorAll("td, th, [role='cell']"));
        let title = "";
        if (cells.length > 0) {
          for (const c of cells) {
            const ct = clean(c.textContent);
            if (ct && ct.length >= 2 && !/^\d+(?:\.\d+)?%?$/.test(ct) && !/^\d{1,2}\/\d{1,2}/.test(ct)) {
              title = ct;
              break;
            }
          }
        } else {
          const parts = Array.from(mr.querySelectorAll("a, strong, span, div")).filter((el) => el.children.length === 0);
          for (const p of parts) {
            const pt = clean(p.textContent);
            if (
              pt &&
              pt.length >= 2 &&
              !/^(points|points earned|points possible|weight|due|assigned|status|grade|assignment)$/i.test(pt) &&
              !/^[\d./%\s]+$/.test(pt) &&
              !/^\d{1,2}\/\d{1,2}/.test(pt)
            ) {
              title = pt;
              break;
            }
          }
          if (!title) {
            title = clean(mTxt.split(/\d{1,2}\/\d{1,2}|\d+\s*\/\s*\d+|\d+%/)[0]);
          }
        }

        if (!title || title.length < 2 || /^(assignment|total|weight|points|status)/i.test(title)) continue;

        if (!found.some((a) => a.title === title)) {
          const pctStr = itemPct
            ? `${itemPct[1]}%`
            : earned !== null && possible !== null && possible > 0
              ? `${Math.round((earned / possible) * 100)}%`
              : "";
          found.push({
            title,
            date: dateMatch ? dateMatch[1] : "",
            earned,
            possible,
            pct: pctStr
          });
        }
      }
      return found;
    }

    let clickedCount = 0;
    let domChangedCount = 0;
    let sampleAfterClick = "";

    for (const catObj of catSummaries) {
      modal = findVisibleModal();
      if (!modal) break;

      const targetLink = Array.from(modal.querySelectorAll("*")).find(
        (el) => clean(el.textContent) === catObj.name && !Array.from(el.children).some((ch) => clean(ch.textContent) === catObj.name)
      );
      if (!targetLink) continue;

      const beforeTxt = clean(modal.textContent);
      clickedCount++;

      triggerClick(targetLink);
      const interactiveAncestor = targetLink.closest("a, button, [role='button'], [tabindex]");
      if (interactiveAncestor && interactiveAncestor !== targetLink) {
        triggerClick(interactiveAncestor);
      }

      let changed = false;
      for (let w = 0; w < 6; w++) {
        await sleep(120);
        modal = findVisibleModal() || document.body;
        if (clean(modal.textContent) !== beforeTxt) {
          changed = true;
          break;
        }
      }

      if (!changed) {
        let rowEl = targetLink.parentElement;
        while (rowEl && rowEl !== modal) {
          if (clean(rowEl.textContent).includes("%") || /points earned/i.test(rowEl.textContent || "")) {
            triggerClick(rowEl);
            break;
          }
          rowEl = rowEl.parentElement;
        }
        for (let w = 0; w < 8; w++) {
          await sleep(140);
          modal = findVisibleModal() || document.body;
          if (clean(modal.textContent) !== beforeTxt) {
            changed = true;
            break;
          }
        }
      }

      if (changed) {
        domChangedCount++;
        await sleep(250);
      }

      modal = findVisibleModal() || document.body;
      if (!sampleAfterClick) {
        sampleAfterClick = clean(modal.textContent).slice(0, 140);
      }

      catObj.assignments = parseAssignmentRows(modal, catObj.name);

      const backBtn = Array.from(modal.querySelectorAll("div, span, a, button")).find((el) => {
        const t = clean(el.textContent).toLowerCase();
        return (t === "back" || t.startsWith("‹ back") || t.startsWith("←") || t.includes("back to")) && el.children.length === 0;
      });
      if (backBtn) {
        triggerClick(backBtn);
        await sleep(350);
      }
    }

    modal = findVisibleModal();
    if (modal) {
      const closeBtn = Array.from(modal.querySelectorAll("button, a")).find(
        (el) => clean(el.textContent).toLowerCase() === "close" || el.getAttribute("aria-label") === "Close"
      );
      if (closeBtn) closeBtn.click();
      await sleep(180);
    }
    cleanupBackdrops();

    return {
      categories: catSummaries,
      debugInfo: `api:${apiStatus}, cats:${catSummaries.length}, clicked:${clickedCount}, changed:${domChangedCount}, sample:"${sampleAfterClick}"`
    };
  }

  for (const c of coursesList) {
    let apiStatus = "none";
    if (!apiUserId) apiStatus = "no-user";
    else if (apiCourses.length === 0) apiStatus = "no-courses";

    const apiCats = await fetchCourseDetailsViaApi(c.course);
    if (apiCats && apiCats.length > 0) {
      c.categories = apiCats;
      c.debugInfo = "api:ok";
    } else if (c.detailBtn) {
      c.detailBtn.click();
      const domRes = await scrapeVisibleModal(apiStatus);
      c.categories = domRes.categories;
      c.debugInfo = domRes.debugInfo;
    }
    delete c.detailBtn;
  }

  cleanupBackdrops();

  return {
    ok: true,
    site: host,
    origin,
    scannedAt: new Date().toISOString(),
    courses: coursesList
  };
})();
