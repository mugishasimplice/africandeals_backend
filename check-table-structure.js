const pool = require('./db');

async function checkTableStructure() {
  try {
    console.log('🔍 Checking order_items table structure...\n');
    
    const [structure] = await pool.query('DESCRIBE order_items');
    console.log('order_items table structure:');
    console.table(structure);
    
    console.log('\n🔍 Sample order_items data:');
    const [sampleData] = await pool.query('SELECT * FROM order_items LIMIT 3');
    console.table(sampleData);
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    process.exit(0);
  }
}

checkTableStructure();