const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const { isValidEmail } = User;
const { protect } = require('../middleware/auth');
const { limit, failures, clientIp } = require('../middleware/rateLimit');
const { serverError } = require('../utils/errors');

// Only accept plain text for these fields; anything else (objects, arrays,
// numbers) is treated as empty so it can't crash the server.
const text = (value) => (typeof value === 'string' ? value : '');

// Compare secrets without leaking timing information.
const safeEqual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

// Rate limits
const FIFTEEN_MIN = 15 * 60 * 1000;
const registerLimit = limit({
  name: 'register',
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many sign-up attempts. Please try again in an hour.',
});
const googleLimit = limit({
  name: 'google',
  windowMs: FIFTEEN_MIN,
  max: 30,
  message: 'Too many sign-in attempts. Please try again in a few minutes.',
});
// Wrong passwords: 10 per account and 30 per IP every 15 minutes.
const loginFailsByEmail = failures({ name: 'login-email', windowMs: FIFTEEN_MIN, max: 10 });
const loginFailsByIp = failures({ name: 'login-ip', windowMs: FIFTEEN_MIN, max: 30 });

// Google OAuth client for verifying ID tokens
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Generate JWT token
const generateToken = (user) => {
  return jwt.sign({ id: user._id, v: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

// @desc    Register a new user (Owner)
// @route   POST /api/auth/register
// @access  Public
router.post('/register', registerLimit, async (req, res) => {
  const { name, password, adminCode } = req.body;
  const email = text(req.body.email);
  const phone = text(req.body.phone);

  // Normalize email so stray whitespace/case never causes a false mismatch
  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ success: false, message: 'Please add an email and password' });
  }

  if (!isValidEmail(normalizedEmail)) {
    return res.status(400).json({ success: false, message: 'Please add a valid email' });
  }

  // Phone number is required for email/password registration
  if (!phone.trim()) {
    return res.status(400).json({ success: false, message: 'Please add a contact phone number' });
  }

  try {
    // Check if user exists
    const userExists = await User.findOne({ email: normalizedEmail });

    if (userExists) {
      return res.status(400).json({ success: false, message: 'User already exists with this email' });
    }

    // Determine role. An admin account is only granted when the correct
    // secret code (set in ADMIN_SIGNUP_CODE) is supplied at signup.
    let role = 'user';
    if (adminCode) {
      if (!process.env.ADMIN_SIGNUP_CODE || !safeEqual(adminCode, process.env.ADMIN_SIGNUP_CODE)) {
        return res.status(400).json({ success: false, message: 'Invalid admin code' });
      }
      role = 'admin';
    }

    // Create user
    const user = await User.create({
      name: text(name).trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      password,
      role,
    });

    if (user) {
      res.status(201).json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        token: generateToken(user),
      });
    } else {
      res.status(400).json({ success: false, message: 'Invalid user data' });
    }
  } catch (error) {
    serverError(res, error);
  }
});

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
router.post('/login', async (req, res) => {
  const email = text(req.body.email);
  const password = text(req.body.password);

  // Normalize email the same way it's normalized at registration time.
  // Without this, a stray leading/trailing space (common with mobile
  // keyboards/autofill/copy-paste) makes findOne() miss an otherwise
  // correct account and the user sees "Invalid email or password".
  const normalizedEmail = email.trim().toLowerCase();
  const ip = clientIp(req);

  if (!normalizedEmail || !password) {
    return res.status(400).json({ success: false, message: 'Please enter your email and password' });
  }

  // Too many wrong passwords recently? Make them wait.
  if (loginFailsByEmail.isBlocked(normalizedEmail) || loginFailsByIp.isBlocked(ip)) {
    return res.status(429).json({
      success: false,
      message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
    });
  }

  // Count this attempt before the password check starts, so many guesses sent
  // at once can't all slip in under the limit.
  loginFailsByEmail.record(normalizedEmail);
  loginFailsByIp.record(ip);

  try {
    // Check for user
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (user && (await user.matchPassword(password))) {
      loginFailsByEmail.reset(normalizedEmail);
      loginFailsByIp.undo(ip);
      res.json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        token: generateToken(user),
      });
    } else {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
  } catch (error) {
    // A server problem isn't a wrong password
    loginFailsByEmail.undo(normalizedEmail);
    loginFailsByIp.undo(ip);
    serverError(res, error);
  }
});

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
router.get('/profile', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (user) {
      res.json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      });
    } else {
      res.status(404).json({ success: false, message: 'User not found' });
    }
  } catch (error) {
    serverError(res, error);
  }
});

// @desc    Sign in / sign up with Google
// @route   POST /api/auth/google
// @access  Public
router.post('/google', googleLimit, async (req, res) => {
  const credential = text(req.body.credential);

  if (!credential) {
    return res.status(400).json({ success: false, message: 'Google credential is required' });
  }

  try {
    // Verify the Google ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { sub: googleId, name, email_verified } = payload;
    const email = (payload.email || '').trim().toLowerCase();

    if (!email_verified) {
      return res.status(401).json({ success: false, message: 'Google account email is not verified' });
    }

    // Find existing user by googleId or email
    let user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (user) {
      // Link the Google account to an existing email-based account if needed.
      // Sign-up never proves the person owns the email, so someone could have
      // registered this email first with their own password. Google has now
      // proven who really owns the email, so remove that password: from here
      // on this account is opened with Google only. Raising tokenVersion also
      // signs out anyone who logged in with that password.
      if (!user.googleId) {
        user = await User.findOneAndUpdate(
          { _id: user._id },
          { $set: { googleId }, $unset: { password: 1 }, $inc: { tokenVersion: 1 } },
          { new: true }
        );
      }
    } else {
      // Create a brand-new Google user (no password, phone collected later)
      user = await User.create({
        name: name || email.split('@')[0],
        email,
        googleId,
      });
    }

    res.status(200).json({
      success: true,
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      token: generateToken(user),
      needsPhone: !user.phone,
    });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(401).json({ success: false, message: 'Google authentication failed' });
  }
});

// @desc    Update the logged-in user's phone number
// @route   PUT /api/auth/phone
// @access  Private
router.put('/phone', protect, async (req, res) => {
  const phone = text(req.body.phone);

  if (!phone.trim()) {
    return res.status(400).json({ success: false, message: 'Please provide a valid phone number' });
  }

  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.phone = phone.trim();
    await user.save();

    res.json({
      success: true,
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    });
  } catch (error) {
    serverError(res, error);
  }
});

module.exports = router;
