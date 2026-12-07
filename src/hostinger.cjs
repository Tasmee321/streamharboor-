'use strict';

// LiteSpeed uses require() for the entry file; the application loads as ESM.
void import('./server.js').then(({ startServer }) => startServer());
