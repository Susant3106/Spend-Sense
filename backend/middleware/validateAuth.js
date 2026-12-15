const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (res, message) => res.status(400).json({ message });

// Checks and cleans the body of POST /api/auth/register
const validateRegister = (req, res, next) => {
  const { name, email, password } = req.body || {};

  if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 50) {
    return bad(res, "Name is required and must be 50 characters or fewer");
  }
  if (typeof email !== "string" || email.trim().length > 254 || !EMAIL_REGEX.test(email.trim())) {
    return bad(res, "Please enter a valid email address");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    return bad(res, "Password must be between 8 and 72 characters");
  }

  req.body.name = name.trim();
  req.body.email = email.trim().toLowerCase();
  next();
};

// Checks and cleans the body of POST /api/auth/login
const validateLogin = (req, res, next) => {
  const { email, password } = req.body || {};

  if (typeof email !== "string" || email.trim() === "") {
    return bad(res, "Email is required");
  }
  if (typeof password !== "string" || password === "") {
    return bad(res, "Password is required");
  }

  req.body.email = email.trim().toLowerCase();
  next();
};

module.exports = { validateRegister, validateLogin };
