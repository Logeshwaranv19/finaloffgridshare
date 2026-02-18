const { exec } = require('child_process');

function addFirewallRule() {
    console.log('Adding Windows Firewall Rule for CouchDB (Port 5984)...');

    // Command to add rule
    // netsh advfirewall firewall add rule name="CouchDB" dir=in action=allow protocol=TCP localport=5984

    const cmd = `netsh advfirewall firewall add rule name="CouchDB" dir=in action=allow protocol=TCP localport=5984`;

    exec(cmd, (error, stdout, stderr) => {
        if (error) {
            console.error(`Error: ${error.message}`);
            console.log('You might need to run this script as Administrator.');
            return;
        }
        if (stderr) {
            console.error(`Stderr: ${stderr}`);
            return;
        }
        console.log(`Output: ${stdout}`);
        console.log('✅ Firewall rule added successfully!');
    });
}

addFirewallRule();
