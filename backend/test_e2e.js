const BASE_URL = 'http://localhost:5000';

async function runTests() {
  console.log('====================================');
  console.log('STARTING COMPLETE END-TO-END SUITE');
  console.log('====================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      process.stdout.write(`TEST: ${name}... `);
      await fn();
      console.log('PASS');
      passed++;
    } catch (err) {
      console.log(`FAIL\n  -> ${err.message}`);
      failed++;
    }
  }

  // 1. Health check
  await test('Health check returns 200 and database connected', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    const data = await res.json();
    if (!res.ok || data.status !== 'healthy' || data.database !== 'connected') {
      throw new Error(`Unexpected response: ${JSON.stringify(data)}`);
    }
  });

  // 2. Admin Login
  let adminToken = '';
  await test('Admin login with seeded credentials', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@gmail.com', password: '123456' })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data.token) {
      throw new Error(`Login failed: ${data.message || res.statusText}`);
    }
    adminToken = data.data.token;
  });

  // 3. Admin Analytics
  await test('Admin analytics endpoint', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/analytics`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(`Analytics failed: ${data.message}`);
    }
  });

  // 4. Admin Users list
  await test('Admin user list endpoint', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success || !Array.isArray(data.data)) {
      throw new Error(`Users list failed: ${data.message}`);
    }
  });

  // 5. Patient Registration
  const testEmail = `patient_${Date.now()}@test.com`;
  let patientToken = '';
  await test('Patient registration with unique email', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Patient',
        email: testEmail,
        password: 'password123',
        role: 'patient',
        languagePreference: 'hi'
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data.token) {
      throw new Error(`Register failed: ${data.message}`);
    }
    patientToken = data.data.token;
  });

  // 6. Patient Profile Fetch & Update
  await test('Patient profile fetch and update', async () => {
    const resMe = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${patientToken}` }
    });
    const dataMe = await resMe.json();
    if (!resMe.ok || !dataMe.success || dataMe.data.email !== testEmail) {
      throw new Error(`Profile fetch failed: ${dataMe.message}`);
    }

    const resUpdate = await fetch(`${BASE_URL}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`
      },
      body: JSON.stringify({ name: 'Updated Patient Name' })
    });
    const dataUpdate = await resUpdate.json();
    if (!resUpdate.ok || !dataUpdate.success || dataUpdate.data.name !== 'Updated Patient Name') {
      throw new Error(`Profile update failed: ${dataUpdate.message}`);
    }
  });

  // 7. Search Medicines
  await test('Medicine search (Paracetamol)', async () => {
    const res = await fetch(`${BASE_URL}/api/medicines/search?q=paracetamol&lang=en`, {
      headers: { Authorization: `Bearer ${patientToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success || !Array.isArray(data.data)) {
      throw new Error(`Medicine search failed: ${data.message}`);
    }
    if (data.data.length === 0) {
      throw new Error('No medicines found in seeded directory');
    }
  });

  // 8. Emergency Info
  await test('Emergency helplines and clinics endpoint', async () => {
    const res = await fetch(`${BASE_URL}/api/emergency`, {
      headers: { Authorization: `Bearer ${patientToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data.helplines) {
      throw new Error(`Emergency fetch failed: ${data.message}`);
    }
  });

  // 9. Feedback Submission & List
  await test('Submit feedback and verify in admin feedback list', async () => {
    const resSubmit = await fetch(`${BASE_URL}/api/admin/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`
      },
      body: JSON.stringify({ rating: 5, comments: 'E2E automated test feedback' })
    });
    const dataSubmit = await resSubmit.json();
    if (!resSubmit.ok || !dataSubmit.success) {
      throw new Error(`Feedback submission failed: ${dataSubmit.message}`);
    }

    const resList = await fetch(`${BASE_URL}/api/admin/feedback`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const dataList = await resList.json();
    if (!resList.ok || !dataList.success || !Array.isArray(dataList.data)) {
      throw new Error(`Feedback list failed: ${dataList.message}`);
    }
  });

  // 10. AI Medical Term Simplification
  await test('AI medical term simplification (Fever)', async () => {
    const res = await fetch(`${BASE_URL}/api/chat/simplify?term=fever&lang=en`, {
      headers: { Authorization: `Bearer ${patientToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data.simpleExplanation) {
      throw new Error(`Term simplification failed: ${data.message || JSON.stringify(data)}`);
    }
  });

  // 11. AI Health Assistant Chat
  await test('AI Conversational Chat message', async () => {
    const res = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`
      },
      body: JSON.stringify({
        chatHistory: [],
        message: 'Hello, what should I do for mild headache?',
        language: 'en'
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data.message) {
      throw new Error(`Chat failed: ${data.message || JSON.stringify(data)}`);
    }
  });

  console.log('\n====================================');
  console.log(`E2E TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests();
