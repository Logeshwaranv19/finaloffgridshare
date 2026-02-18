const http = require('http');

const options = {
    hostname: '127.0.0.1',
    port: 5984,
    path: '/offgrid_files/_all_docs?include_docs=true',
    method: 'GET',
    auth: 'logesh:logeshv@19',
};

const req = http.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => data += chunk);
    res.on('end', () => {
        console.log('Status:', res.statusCode);
        console.log('Body:', data);
    });
});

req.on('error', (e) => {
    console.error(`Problem with request: ${e.message}`);
});

req.end();
