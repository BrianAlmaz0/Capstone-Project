export async function writeAdminAudit(db, req, action, target, reason = null, metadata = {}) {
  await db.collection('adminAuditLog').insertOne({
    adminId: req.user.userId,
    adminEmail: req.user.email,
    action,
    targetType: target.type,
    targetId: String(target.id),
    reason,
    metadata,
    createdAt: new Date(),
  });
}
