const http = require('http');

const options = {
    hostname: '127.0.0.1',
    port: 5984,
    auth: 'logesh:logeshv@19',
    headers: { 'Content-Type': 'application/json' }
};

async function request(path, method = 'GET', body = null) {
    return new Promise((resolve) => {
        const req = http.request({ ...options, path, method }, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data }));
        });
        req.on('error', (e) => resolve({ status: 0, error: e.message }));
        if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
        req.end();
    });
}

async function fix() {
    console.log('--- CouchDB Sync Fix Tool ---');

    // 1. Check Connection
    const welcome = await request('/');
    if (welcome.status !== 200) {
        console.error('❌ Error: Could not connect to CouchDB. Is it running?');
        return;
    }
    console.log('✅ Connected to CouchDB.');

    // 2. Create Database if missing
    console.log('Checking "offgrid_files" database...');
    const dbCheck = await request('/offgrid_files');
    if (dbCheck.status === 404) {
        console.log('Creating "offgrid_files" database...');
        await request('/offgrid_files', 'PUT');
    }
    console.log('✅ Database "offgrid_files" is ready.');

    // 3. Configure CORS and File Size Limits
    console.log('Updating Server Configurations...');
    const configs = [
        { s: 'httpd', k: 'enable_cors', v: '"true"' },
        { s: 'cors', k: 'origins', v: '"*"' },
        { s: 'cors', k: 'credentials', v: '"true"' },
        { s: 'cors', k: 'methods', v: '"GET, PUT, POST, HEAD, DELETE, OPTIONS"' },
        { s: 'cors', k: 'headers', v: '"accept, authorization, content-type, origin, referer, x-csrf-token, cache-control, pragma"' },
        { s: 'chttpd', k: 'bind_address', v: '"0.0.0.0"' },
        { s: 'httpd', k: 'bind_address', v: '"0.0.0.0"' },
        { s: 'chttpd', k: 'max_http_request_size', v: '"104857600"' }, // 100MB Limit
        { s: 'couchdb', k: 'max_attachment_size', v: '"104857600"' }   // 100MB Limit
    ];

    for (const conf of configs) {
        const res = await request(`/_node/nonode@nohost/_config/${conf.s}/${conf.k}`, 'PUT', conf.v);
        if (res.status !== 200) {
            // Try alternative node name if default fails
            await request(`/_node/_local/_config/${conf.s}/${conf.k}`, 'PUT', conf.v);
        }
    }
    console.log('✅ CORS and File Limits configured.');
    console.log('\n--- FIX COMPLETE ---');
    console.log('Please RESTART your CouchDB Service for all changes to take effect.');
}

fix();
