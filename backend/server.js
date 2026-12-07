const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const securityHeaders = require('./middleware/securityHeaders');

// Load environment variables
dotenv.config();

// Log unexpected async errors instead of letting one bad request crash the
// whole server (Express 4 doesn't catch errors thrown in async routes).
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

// Connect to MongoDB
connectDB();

const app = express();
app.disable('x-powered-by');

// Middleware
app.use(securityHeaders);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/listings', require('./routes/listings'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/pricing', require('./routes/pricing'));

// Base Route
app.get('/', (req, res) => {
  res.send('Mero Kotha API is running...');
});

// Error handling middleware
app.use((err, req, res, next) => {
  // Bad JSON from the client is the client's fault; say so plainly.
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ success: false, message: 'Invalid request body' });
  }
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Something went wrong. Please try again.',
  });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});
