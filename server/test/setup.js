process.env.NODE_ENV = 'test'
process.env.MONGODB_DB_NAME = 'xyvorine_test'
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-characters'
process.env.SYNC_ENABLED = 'false'
process.env.SAM_API_KEY = ''
process.env.AI_SERVICE_URL = 'http://127.0.0.1:1'
process.env.AI_SERVICE_KEY = 'test-internal-key-that-is-long-enough-123'

// Keeps config validation satisfied when no database is configured; database-backed suites skip themselves.
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/unused'
