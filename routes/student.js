const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db/pool");
const auth = require("../utils/auth"); // middleware for token auth

const router = express.Router();

// MySQL query helper
function poolQuery(sql, params) {
  return new Promise((resolve, reject) => {
    pool.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

/* ============== REGISTER TO COURSE =============== */
router.post("/register-to-course", auth, async (req, res) => {
  try {
    const { courseId } = req.body;
    const studentId = req.user.studentId;

    if (!courseId || !studentId)
      return res.status(400).json({ message: "Invalid data" });

    const existing = await poolQuery(
      "SELECT * FROM student_courses WHERE student_id = ? AND course_id = ?",
      [studentId, courseId]
    );

    if (existing.length > 0)
      return res.status(400).json({ message: "Already enrolled" });

    await poolQuery(
      "INSERT INTO student_courses (student_id, course_id, enrolled_at) VALUES (?, ?, NOW())",
      [studentId, courseId]
    );

    res.json({ message: "Course registered successfully" });

  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ============== CHANGE PASSWORD ================= */
router.put("/change-password", auth, async (req, res) => {
  try {
    const { newPassword, confirmPassword } = req.body;

    if (!newPassword || !confirmPassword)
      return res.status(400).json({ message: "All fields are required" });

    if (newPassword !== confirmPassword)
      return res.status(400).json({ message: "Passwords do not match" });

    if (newPassword.length < 4)
      return res.status(400).json({ message: "Password must be at least 4 characters" });

    const hashed = await bcrypt.hash(newPassword, 10);
    await poolQuery(
      "UPDATE users SET password = ? WHERE email = ?",
      [hashed, req.user.email]
    );

    res.json({ message: "Password changed successfully" });

  } catch (err) {
    console.error("CHANGE PASSWORD ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ============== GET MY COURSES ================= */
router.get("/my-courses", auth, async (req, res) => {
  try {
    const courses = await poolQuery(
      `SELECT c.* 
       FROM courses c 
       JOIN student_courses sc ON c.course_id = sc.course_id 
       WHERE sc.student_id = ?`,
      [req.user.studentId]
    );

    res.json(courses);

  } catch (err) {
    console.error("MY COURSES ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===== GET COURSES WITH VALID VIDEOS ===== */
router.get("/my-course-with-videos", auth, async (req, res) => {
  try {
    const courses = await poolQuery(
      `SELECT c.course_id, c.course_name, c.video_expire_days, sc.enrolled_at
       FROM courses c
       JOIN student_courses sc ON c.course_id = sc.course_id
       WHERE sc.student_id = ?`,
      [req.user.studentId]
    );

    const result = [];
    const today = new Date();

    for (let course of courses) {
      const videos = await poolQuery("SELECT * FROM videos WHERE course_id = ?", [course.course_id]);

      const validVideos = videos.filter(v => {
        const expiry = new Date(course.enrolled_at);
        expiry.setDate(expiry.getDate() + course.video_expire_days);
        return today <= expiry;
      });

      if (validVideos.length > 0) result.push({ course, videos: validVideos });
    }

    res.json(result);

  } catch (err) {
    console.error("COURSE VIDEOS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
