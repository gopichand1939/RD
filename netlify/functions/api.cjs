const serverless = require('serverless-http');
const { app } = require('../../app/server/index');

module.exports.handler = serverless(app);
