const { Client } = require('pg');
const fs = require('fs');
const path = require('path');


let projectRef = 'wdzxecliqyvdhbtqryfv'; // fallback to user's new project ref
try {
  const envPath = path.join(__dirname, '../.env.local');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    const match = envContent.match(/NEXT_PUBLIC_SUPABASE_URL=https:\/\/([^.]+)\.supabase\.co/);
    if (match && match[1]) {
      projectRef = match[1].trim();
      console.log(`Parsed projectRef from .env.local: ${projectRef}`);
    }
  }
} catch (e) {
  console.warn('Could not parse .env.local for projectRef, using fallback');
}

const password = 'Pavani@#123';
const user = `postgres.${projectRef}`;

// List of most common Supabase AWS regional poolers to check (both aws-0 and aws-1 prefixes)
const hosts = [
  'aws-1-ap-northeast-1.pooler.supabase.com', // User's active pooler
  'aws-0-ap-northeast-1.pooler.supabase.com',
  'aws-0-ap-south-1.pooler.supabase.com',
  'aws-1-ap-south-1.pooler.supabase.com',
  'aws-0-ap-southeast-1.pooler.supabase.com',
  'aws-1-ap-southeast-1.pooler.supabase.com',
  'aws-0-us-east-1.pooler.supabase.com',
  'aws-1-us-east-1.pooler.supabase.com',
  'aws-0-us-west-1.pooler.supabase.com',
  'aws-1-us-west-1.pooler.supabase.com'
];

async function tryConnect(host) {
  console.log(`Trying connection to pooler (${host})...`);
  
  const client = new Client({
    user,
    password,
    host,
    database: 'postgres',
    port: 6543,
    ssl: { rejectUnauthorized: false }
  });

  try {
    // Set connection timeout to 4 seconds
    const connectPromise = client.connect();
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Connection timeout')), 4000)
    );
    
    await Promise.race([connectPromise, timeoutPromise]);
    return client;
  } catch (err) {
    console.log(`Failed to connect to ${host}: ${err.message}`);
    await client.end().catch(() => {});
    return null;
  }
}

async function main() {
  let activeClient = null;
  let activeHost = '';

  for (const host of hosts) {
    activeClient = await tryConnect(host);
    if (activeClient) {
      activeHost = host;
      break;
    }
  }

  if (!activeClient) {
    console.error('\nCould not connect to any regional database poolers. Please check if your database password is correct or if your network blocks outbound port 6543.');
    process.exit(1);
  }

  console.log(`\nConnected successfully to Supabase DB pooler: ${activeHost}!`);

  try {
    // 1. Read and run schema.sql
    console.log('\nReading schema.sql...');
    const schemaPath = path.join(__dirname, '../supabase/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    
    console.log('Executing schema.sql...');
    await activeClient.query(schemaSql);
    console.log('Schema created successfully!');

    // 2. Read and run policies.sql
    console.log('\nReading policies.sql...');
    const policiesPath = path.join(__dirname, '../supabase/policies.sql');
    const policiesSql = fs.readFileSync(policiesPath, 'utf8');
    
    console.log('Executing policies.sql (RLS and Buckets)...');
    await activeClient.query(policiesSql);
    console.log('Policies applied successfully!');

    console.log('\nDatabase setup complete! SplitX is fully initialized and ready to use.');
  } catch (err) {
    console.error('\nError executing database setup:', err);
  } finally {
    await activeClient.end();
  }
}

main();
