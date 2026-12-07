// Send a safe error response. Validation problems go back to the user so they
// can fix their input; anything unexpected is logged on the server and the
// user only sees a generic message (no internal details leak out).
const serverError = (res, error) => {
  if (error && error.name === 'ValidationError' && error.errors) {
    const message = Object.values(error.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ success: false, message });
  }
  if (error && error.name === 'CastError') {
    return res.status(404).json({ success: false, message: 'Not found' });
  }
  if (error && error.code === 11000) {
    return res.status(400).json({ success: false, message: 'That record already exists' });
  }
  console.error(error);
  return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
};

// Treat user text as plain text inside a MongoDB regex (no regex tricks).
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { serverError, escapeRegex };
