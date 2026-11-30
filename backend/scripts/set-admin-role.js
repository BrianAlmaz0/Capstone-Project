import { MongoClient } from 'mongodb';
import { normalizeEmail } from '../utils.js';

const [operation, rawEmail] = process.argv.slice(2);
if (!['grant', 'revoke'].includes(operation) || !rawEmail) {
  console.error('Usage: npm run admin:grant -- person@myhunter.cuny.edu');
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set.');
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const db = client.db();
  const users = db.collection('users');
  const email = normalizeEmail(rawEmail);
  const user = await users.findOne({ email });
  if (!user) throw new Error(`No account exists for ${email}.`);
  if (!user.isVerified) throw new Error('Only a verified account can be an administrator.');
  const role = operation === 'grant' ? 'admin' : 'student';
  if (operation === 'revoke' && user.role === 'admin'
      && await users.countDocuments({ role: 'admin' }) <= 1) {
    throw new Error('The final administrator cannot be revoked.');
  }
  await users.updateOne({ _id: user._id }, { $set: { role, status: user.status ?? 'active' } });
  await db.collection('adminAuditLog').insertOne({
    adminId: 'system-cli', adminEmail: null, action: 'user.role_changed', targetType: 'user',
    targetId: user._id.toString(), reason: `Administrator role ${operation === 'grant' ? 'granted' : 'revoked'} from the server CLI.`,
    metadata: { from: user.role ?? 'student', to: role }, createdAt: new Date(),
  });
  console.log(`${email} is now a ${role}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
