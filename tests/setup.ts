// Integration tests need a disposable PostgreSQL database whose name contains "test".
process.env.SQL_HOST ||= 'localhost';
process.env.SQL_USER ||= 'postgres';
process.env.SQL_PASSWORD ||= 'postgres';
process.env.SQL_DB_NAME = process.env.TEST_DB_NAME || 'mevent_test';
process.env.SQL_ADMIN_USER = '';
process.env.PAYMENT_MODE = 'mock';
process.env.ADMIN_EMAILS = 'boss@example.com';
process.env.GEMINI_API_KEY = '';
process.env.RATE_LIMIT_FACTOR = '1000';
