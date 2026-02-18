const http = require('http');

const options = {
    hostname: 'localhost',
    port: 5984,
    path: '/',
    method: 'OPTIONS',
    headers: {
        'Origin': 'http://localhost:8080',
        'Access-Control-Request-Method': 'GET'
    }
};

const req = http.request(options, (res) => {
    console.log(`STATUS: ${res.statusCode}`);
    console.log('CORS Headers:');
    console.log(`Access-Control-Allow-Origin: ${res.headers['access-control-allow-origin']}`);
    console.log(`Access-Control-Allow-Credentials: ${res.headers['access-control-allow-credentials']}`);
});

req.on('error', (e) => {
    console.error(`problem with request: ${e.message}`);
});

req.end();
