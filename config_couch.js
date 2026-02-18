const http = require('http');

const options = {
    hostname: 'localhost',
    port: 5984,
    auth: 'logesh:logeshv@19',
    method: 'GET', // Default to GET for probing
    headers: {
        'Content-Type': 'application/json'
    }
};

const configs = [
    { section: 'httpd', key: 'enable_cors', value: '"true"' },
    { section: 'chttpd', key: 'bind_address', value: '"0.0.0.0"' },
    { section: 'httpd', key: 'bind_address', value: '"0.0.0.0"' },
    { section: 'cors', key: 'origins', value: '"*"' },
    { section: 'cors', key: 'credentials', value: '"true"' },
    { section: 'cors', key: 'methods', value: '"GET, PUT, POST, HEAD, DELETE, OPTIONS"' },
    { section: 'cors', key: 'headers', value: '"accept, authorization, content-type, origin, referer, x-csrf-token, cache-control, pragma"' }
];

async function getNodeName() {
    return new Promise((resolve) => {
        const req = http.get({ ...options, path: '/_membership' }, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                if (res.statusCode === 200) {
                    try {
                        const json = JSON.parse(data);
                        // Use the first node name found
                        if (json.all_nodes && json.all_nodes.length > 0) {
                            resolve(json.all_nodes[0]);
                        } else {
                            resolve('_local');
                        }
                    } catch (e) {
                        resolve('_local');
                    }
                } else {
                    resolve('_local');
                }
            });
        });
        req.on('error', () => resolve('_local'));
    });
}

function updateConfig(nodeName, config) {
    return new Promise((resolve) => {
        const reqOptions = {
            ...options,
            method: 'PUT',
            path: `/_node/${nodeName}/_config/${config.section}/${config.key}`
        };

        const req = http.request(reqOptions, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    console.log(`Updated ${config.section}/${config.key}: ${data}`);
                } else {
                    // If node-based config fails, try non-node based (older CouchDB or specific setups)
                    // But usually _local should work if specific node name failed.
                    // Let's just log error.
                    console.log(`Failed ${config.section}/${config.key} on ${nodeName}: ${res.statusCode} ${data}`);

                    // Fallback verify: try without /_node/ prefix if it was _local, just in case
                    if (nodeName.startsWith('_')) {
                        updateConfigSimple(config).then(resolve);
                        return;
                    }
                }
                resolve();
            });
        });

        req.on('error', (e) => {
            console.error(`Request error: ${e.message}`);
            resolve();
        });

        req.write(config.value);
        req.end();
    });
}

function updateConfigSimple(config) {
    return new Promise((resolve) => {
        const reqOptions = {
            ...options,
            method: 'PUT',
            path: `/_config/${config.section}/${config.key}`
        };
        const req = http.request(reqOptions, (res) => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    console.log(`Updated (simple) ${config.section}/${config.key}: ${data}`);
                }
                resolve();
            });
        });
        req.on('error', () => resolve());
        req.write(config.value);
        req.end();
    });
}

async function main() {
    console.log('Finding CouchDB node...');
    const nodeName = await getNodeName();
    console.log('Using node:', nodeName);

    console.log('Configuring CouchDB CORS...');
    for (const config of configs) {
        await updateConfig(nodeName, config);
    }
    console.log('Done.');
}

main();
