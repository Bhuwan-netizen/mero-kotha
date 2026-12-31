const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Each part of this pattern can match in only one way, so checking even a very
// long junk value stays fast. Nested repeats like (\w+)* would freeze the server.
const EMAIL_PATTERN = /^[\w.+%-]+@[\w-]+(\.[\w-]+)+$/;
const MAX_EMAIL_LENGTH = 254;

const isValidEmail = (value) =>
  typeof value === 'string' && value.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(value);

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please add a name'],
    },
    email: {
      type: String,
      required: [true, 'Please add an email'],
      unique: true,
      validate: [isValidEmail, 'Please add a valid email'],
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      // Optional: Google users won't have a phone initially (prompted after sign-in)
      default: '',
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true, // allows multiple docs without a googleId
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    password: {
      type: String,
      // Required only for accounts that did not sign up via Google
      required: [
        function () {
          return !this.googleId;
        },
        'Please add a password',
      ],
      minlength: 6,
      select: false,
    },
    // Raised to sign the account out everywhere: login tokens carry the version
    // they were issued with and stop working once it changes.
    tokenVersion: {
      type: Number,
      default: 0,
    },
    // Listings this user has saved / bookmarked (favorites).
    savedListings: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Listing',
      },
    ],
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
UserSchema.pre('save', async function (next) {
  // Skip if password unchanged or not set (e.g. Google accounts)
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare password
UserSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false; // Google-only account, no password set
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', UserSchema);
module.exports.isValidEmail = isValidEmail;
