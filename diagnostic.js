const http = require('http');
const options = {
    hostname: 'localhost',
    port: 5984,
    path: '/offgrid_files',
    method: 'GET',
    auth: 'logesh:logeshv@19'
};
const req = http.request(options, (res) => {
    console.log(`DB Check STATUS: ${res.statusCode}`);
    if (res.statusCode === 200) {
        console.log('Database exists and is accessible.');
    } else if (res.statusCode === 404) {
        console.log('Database does NOT exist.');
        createDb();
    } else if (res.statusCode === 401) {
        console.log('Authentication failed.');
    } else {
        console.log('Other error.');
    }
});

req.on('error', (e) => {
    console.error(`problem with request: ${e.message}`);
});

req.end();

function createDb() {
    const createOptions = { ...options, method: 'PUT' };
    const createReq = http.request(createOptions, (res) => {
        console.log(`Create DB STATUS: ${res.statusCode}`);
    });
    createReq.end();
}
