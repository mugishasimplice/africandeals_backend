const http = require('http');

// Test configuration
const SERVER_PORT = 3001;
let pdaToken = null;
let psmToken = null;

// Utility function to make HTTP requests
function makeRequest(options, data = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    const parsedBody = body ? JSON.parse(body) : {};
                    resolve({
                        statusCode: res.statusCode,
                        body: parsedBody
                    });
                } catch (e) {
                    resolve({
                        statusCode: res.statusCode,
                        body: body
                    });
                }
            });
        });

        req.on('error', reject);
        if (data) {
            req.write(JSON.stringify(data));
        }
        req.end();
    });
}

async function testAuthentication() {
    console.log('🔐 Testing Authentication...');
    
    try {
        // Test PDA login
        const pdaResponse = await makeRequest({
            hostname: 'localhost',
            port: SERVER_PORT,
            path: '/api/auth/agent-login',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            email: 'pda.test@example.com',
            password: 'testpass123'
        });

        if (pdaResponse.statusCode === 200 && pdaResponse.body.token) {
            pdaToken = pdaResponse.body.token;
            console.log('✅ PDA authentication successful');
        } else {
            console.log('❌ PDA authentication failed:', pdaResponse.statusCode);
            return false;
        }

        // Test PSM login
        const psmResponse = await makeRequest({
            hostname: 'localhost',
            port: SERVER_PORT,
            path: '/api/auth/agent-login',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            email: 'psm.test@example.com',
            password: 'testpass123'
        });

        if (psmResponse.statusCode === 200 && psmResponse.body.token) {
            psmToken = psmResponse.body.token;
            console.log('✅ PSM authentication successful');
        } else {
            console.log('❌ PSM authentication failed:', psmResponse.statusCode);
            return false;
        }

        return true;
    } catch (error) {
        console.log('❌ Authentication test failed:', error.message);
        return false;
    }
}

async function testPSMEndpoints() {
    console.log('\n🏪 Testing PSM Endpoints...');
    
    if (!psmToken) {
        console.log('❌ No PSM token available');
        return false;
    }

    const endpoints = [
        { path: '/api/pickup-site-manager/profile', method: 'GET', name: 'Profile' },
        { path: '/api/pickup-site-manager/dashboard', method: 'GET', name: 'Dashboard' },
        { path: '/api/pickup-site-manager/orders', method: 'GET', name: 'Orders' },
        { path: '/api/pickup-site-manager/ready-pickups', method: 'GET', name: 'Ready Pickups' },
        { path: '/api/pickup-site-manager/inventory', method: 'GET', name: 'Inventory' },
        { path: '/api/pickup-site-manager/commissions', method: 'GET', name: 'Commissions' },
        { path: '/api/pickup-site-manager/manual-orders', method: 'GET', name: 'Manual Orders' }
    ];

    let passed = 0;
    for (const endpoint of endpoints) {
        try {
            const response = await makeRequest({
                hostname: 'localhost',
                port: SERVER_PORT,
                path: endpoint.path,
                method: endpoint.method,
                headers: { 
                    'Authorization': `Bearer ${psmToken}`,
                    'Content-Type': 'application/json' 
                }
            });

            if (response.statusCode === 200) {
                console.log(`✅ ${endpoint.name}: Working (${response.statusCode})`);
                passed++;
            } else if (response.statusCode === 404) {
                console.log(`⚠️ ${endpoint.name}: Not found (${response.statusCode})`);
            } else {
                console.log(`❌ ${endpoint.name}: Failed (${response.statusCode})`);
                if (response.body && response.body.error) {
                    console.log(`   Error: ${response.body.error}`);
                }
            }
        } catch (error) {
            console.log(`❌ ${endpoint.name}: ${error.message}`);
        }
    }

    console.log(`📊 PSM Endpoints: ${passed}/${endpoints.length} working`);
    return passed >= endpoints.length * 0.8; // 80% success rate
}

async function testPDAEndpoints() {
    console.log('\n🚛 Testing PDA Endpoints...');
    
    if (!pdaToken) {
        console.log('❌ No PDA token available');
        return false;
    }

    const endpoints = [
        { path: '/api/pickup-delivery-agent/profile', method: 'GET', name: 'Profile' },
        { path: '/api/pickup-delivery-agent/available-orders', method: 'GET', name: 'Available Orders' },
        { path: '/api/pickup-delivery-agent/active-orders', method: 'GET', name: 'Active Orders' },
        { path: '/api/pickup-delivery-agent/order-history', method: 'GET', name: 'Order History' },
        { path: '/api/pickup-delivery-agent/dashboard-stats', method: 'GET', name: 'Dashboard Stats' }
    ];

    let passed = 0;
    for (const endpoint of endpoints) {
        try {
            const response = await makeRequest({
                hostname: 'localhost',
                port: SERVER_PORT,
                path: endpoint.path,
                method: 'GET',
                headers: { 
                    'Authorization': `Bearer ${pdaToken}`,
                    'Content-Type': 'application/json' 
                }
            });

            if (response.statusCode === 200) {
                console.log(`✅ ${endpoint.name}: Working (${response.statusCode})`);
                passed++;
            } else if (response.statusCode === 404) {
                console.log(`⚠️ ${endpoint.name}: Not found (${response.statusCode})`);
            } else {
                console.log(`❌ ${endpoint.name}: Failed (${response.statusCode})`);
                if (response.body && response.body.error) {
                    console.log(`   Error: ${response.body.error}`);
                }
            }
        } catch (error) {
            console.log(`❌ ${endpoint.name}: ${error.message}`);
        }
    }

    console.log(`📊 PDA Endpoints: ${passed}/${endpoints.length} working`);
    return passed >= endpoints.length * 0.8; // 80% success rate
}

async function testPSMPostEndpoints() {
    console.log('\n📝 Testing PSM POST Endpoints...');
    
    if (!psmToken) {
        console.log('❌ No PSM token available');
        return false;
    }

    const postEndpoints = [
        {
            path: '/api/pickup-site-manager/verify-code',
            method: 'POST',
            name: 'Verify Code',
            data: { verification_code: 'PK001' }
        },
        {
            path: '/api/pickup-site-manager/notify-pda/test-order-123',
            method: 'POST',
            name: 'Notify PDA',
            data: { message: 'Order ready', timestamp: new Date().toISOString() }
        },
        {
            path: '/api/pickup-site-manager/notify-buyer/test-order-123',
            method: 'POST',
            name: 'Notify Buyer',
            data: { 
                message: 'Order ready for pickup',
                contact_method: 'sms',
                pickup_location: 'Test Site'
            }
        }
    ];

    let passed = 0;
    for (const endpoint of postEndpoints) {
        try {
            const response = await makeRequest({
                hostname: 'localhost',
                port: SERVER_PORT,
                path: endpoint.path,
                method: endpoint.method,
                headers: { 
                    'Authorization': `Bearer ${psmToken}`,
                    'Content-Type': 'application/json' 
                }
            }, endpoint.data);

            if (response.statusCode === 200) {
                console.log(`✅ ${endpoint.name}: Working (${response.statusCode})`);
                passed++;
            } else {
                console.log(`❌ ${endpoint.name}: Failed (${response.statusCode})`);
                if (response.body && response.body.error) {
                    console.log(`   Error: ${response.body.error}`);
                }
            }
        } catch (error) {
            console.log(`❌ ${endpoint.name}: ${error.message}`);
        }
    }

    console.log(`📊 PSM POST Endpoints: ${passed}/${postEndpoints.length} working`);
    return passed >= postEndpoints.length * 0.8;
}

async function runIntegrationTests() {
    console.log('🚀 Frontend-Backend Integration Tests');
    console.log('='.repeat(50));

    const results = {
        authentication: await testAuthentication(),
        psmEndpoints: await testPSMEndpoints(),
        pdaEndpoints: await testPDAEndpoints(),
        psmPostEndpoints: await testPSMPostEndpoints()
    };

    console.log('\n📊 Integration Test Results:');
    console.log('='.repeat(35));
    
    let passed = 0;
    const total = Object.keys(results).length;

    for (const [test, success] of Object.entries(results)) {
        const status = success ? '✅' : '❌';
        const name = test.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
        console.log(`${status} ${name}: ${success ? 'PASSED' : 'FAILED'}`);
        if (success) passed++;
    }

    const successRate = Math.round((passed / total) * 100);
    console.log(`\n🎯 Overall: ${passed}/${total} tests passed (${successRate}%)`);

    if (successRate === 100) {
        console.log('🎉 All integration tests passed! Frontend-Backend communication is working perfectly!');
    } else if (successRate >= 75) {
        console.log('✅ Most integration tests passed! System is largely functional.');
    } else {
        console.log('⚠️ Some integration tests failed. System needs attention.');
    }

    console.log('\n📝 System Status Summary:');
    console.log('- Authentication: ' + (results.authentication ? '✅ Working' : '❌ Failed'));
    console.log('- PSM GET APIs: ' + (results.psmEndpoints ? '✅ Working' : '❌ Failed'));
    console.log('- PDA APIs: ' + (results.pdaEndpoints ? '✅ Working' : '❌ Failed'));
    console.log('- PSM POST APIs: ' + (results.psmPostEndpoints ? '✅ Working' : '❌ Failed'));

    console.log('\n🌐 Frontend Access:');
    console.log('- PSM Dashboard: http://localhost:3001/agent/psm-dashboard.html');
    console.log('- PDA Dashboard: http://localhost:3001/agent/pickup-delivery-dashboard.html');
    console.log('- Test Credentials: pda.test@example.com / psm.test@example.com (password: testpass123)');

    return successRate >= 75;
}

// Run tests
if (require.main === module) {
    runIntegrationTests().then(success => {
        process.exit(success ? 0 : 1);
    }).catch(error => {
        console.error('❌ Integration test runner failed:', error);
        process.exit(1);
    });
}

module.exports = { runIntegrationTests };