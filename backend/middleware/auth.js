const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Find the user a login token belongs to. Returns null if the user is gone or
// was signed out since the token was issued. Tokens from before versions
// existed count as version 0.
const findTokenUser = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user = await User.findById(decoded.id).select('-password');
  if (!user || (decoded.v || 0) !== (user.tokenVersion || 0)) return null;
  return user;
};

const protect = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer') ? header.split(' ')[1] : '';

  // Send exactly one response per request: replying twice throws, and an
  // error thrown here would take the whole server down.
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
  }

  try {
    req.user = await findTokenUser(token);
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(401).json({ success: false, message: 'Not authorized, token failed' });
  }

  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Not authorized, user not found' });
  }

  next();
};

// Restrict a route to admins only. Must run AFTER `protect`.
const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Admin access required' });
};

// Like `protect`, but never rejects the request. If a valid token is present
// it attaches req.user; otherwise req.user stays undefined and the route
// continues as an anonymous request. Used on public routes that need to
// give owners/admins a bit of extra visibility (e.g. previewing their own
// pending listing).
const optionalAuth = async (req, res, next) => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer')) {
    try {
      const token = header.split(' ')[1];
      req.user = await findTokenUser(token);
    } catch (error) {
      // Invalid/expired token on a public route — just proceed anonymously.
    }
  }
  next();
};

module.exports = { protect, admin, optionalAuth };
