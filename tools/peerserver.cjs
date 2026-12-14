const { PeerServer } = require('peer');
PeerServer({ port: 9000, path: '/myapp', host: '127.0.0.1' }, s => console.log('peer up', s.address()));
