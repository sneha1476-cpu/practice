const express = require("express");
const CryptoJS = require("crypto-js");
const pool = require("../db/pool");
const auth = require("../utils/auth");

const router = express.Router();

// 🔐 Secret key for password hashing
const PASSWORD_SECRET = "my_secret_key";

// -----------------------------------
// MySQL Query Helper
// -----------------------------------
function poolQuery(sql, params) {
  return new Promise((resolve, reject) => {
    pool.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

/* =====================================================
   API URL: http://localhost:4000/student/register-to-course
   METHOD : POST
   BODY   :
   {
     "courseId": number,
     "email": string,
     "name": string,
     "mobileNo": string
   }
===================================================== */
router.post("/register-to-course", auth, async (req, res) => {
  try {
    const { courseId, email, name, mobileNo } = req.body;
    const studentId = req.user.studentId;

    if (!courseId || !email || !name || !mobileNo) {
      return res.status(400).json({ message: "Invalid data" });
    }

    const existing = await poolQuery(
      "SELECT * FROM student_courses WHERE student_id = ? AND course_id = ?",
      [studentId, courseId]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: "Already enrolled" });
    }

    await poolQuery(
      `INSERT INTO student_courses
       (student_id, course_id, email, name, mobile_no, enrolled_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [studentId, courseId, email, name, mobileNo]
    );

    res.json({ message: "Course registered successfully" });

  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =====================================================
   API URL: http://localhost:4000/student/change-password
   METHOD : PUT
   BODY   :
   {
     "newPassword": string,
     "confirmPassword": string
   }
===================================================== */
router.put("/change-password", auth, async (req, res) => {
  try {
    const { newPassword, confirmPassword } = req.body;

    if (!newPassword || !confirmPassword) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({
        message: "Password must be at least 4 characters"
      });
    }

    const hashedPassword = CryptoJS.SHA256(
      newPassword + PASSWORD_SECRET
    ).toString();

    await poolQuery(
      "UPDATE users SET password = ? WHERE email = ?",
      [hashedPassword, req.user.email]
    );

    res.json({ message: "Password changed successfully" });

  } catch (err) {
    console.error("CHANGE PASSWORD ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* =====================================================
   API URL: http://localhost:4000/student/my-courses
   METHOD : GET
   BODY   : NO BODY (JWT Token Required)
===================================================== */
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

/* =====================================================
   API URL: http://localhost:4000/student/my-course-with-videos
   METHOD : GET
   BODY   : NO BODY (JWT Token Required)
===================================================== */
router.get("/my-course-with-videos", auth, async (req, res) => {
  try {
    const courses = await poolQuery(
      `SELECT c.course_id, c.course_name,
              c.video_expire_days, sc.enrolled_at
       FROM courses c
       JOIN student_courses sc ON c.course_id = sc.course_id
       WHERE sc.student_id = ?`,
      [req.user.studentId]
    );

    const today = new Date();
    const result = [];

    for (let course of courses) {
      const videos = await poolQuery(
        "SELECT * FROM videos WHERE course_id = ?",
        [course.course_id]
      );

      const validVideos = videos.filter(video => {
        const expiry = new Date(course.enrolled_at);
        expiry.setDate(expiry.getDate() + course.video_expire_days);
        return today <= expiry;
      });

      if (validVideos.length > 0) {
        result.push({ course, videos: validVideos });
      }
    }

    res.json(result);

  } catch (err) {
    console.error("COURSE VIDEOS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
