// Initialize PouchDB database
// This creates a local IndexedDB database named 'offgrid_files'
const db = new PouchDB('offgrid_files');

// Log database info to verify creation
db.info().then(function (info) {
    console.log('PouchDB Info:', JSON.stringify(info));
    console.log('Adapter Used:', db.adapter);
}).catch(function (err) {
    console.error('PouchDB Creation Error:', err);
});

// Export the database instance for use in other modules
// Since we are not using a bundler like Webpack yet, we attach it to window for simplicity
window.offGridDB = db;
