const path = require('path');
const Module = require('module');

// Allow root execution to resolve dependencies from backend/node_modules
const backendNodeModules = path.join(__dirname, 'backend', 'node_modules');
module.paths.unshift(backendNodeModules);

require('./backend/server.js');
