# Database Backup and Recovery

## Overview

This document describes the backup and recovery strategy for the Apex Properties MongoDB database.

## Backup Strategy

### Backup Provider

Apex Properties uses **MongoDB Atlas** for database hosting. MongoDB Atlas provides automated continuous cloud backups with point-in-time recovery.

### Backup Frequency

- **Continuous cloud backups**: MongoDB Atlas takes continuous snapshots with point-in-time recovery capability
- **Snapshot retention**: Configurable in Atlas (default is typically 24 hours for free tier, up to 7 days or more for paid tiers)
- **Backup window**: Automatically managed by MongoDB Atlas

### Retention Period

Retention depends on the MongoDB Atlas cluster tier:
- **Shared clusters**: 24 hours
- **Dedicated clusters (M10+)**: Up to 7 days
- **Multi-region clusters**: Configurable cross-region replication

### Access Permissions

Backup access is controlled through MongoDB Atlas:
- Organization Owner: Full access to backups and restores
- Organization Member: Depends on assigned role
- Project Owner: Can manage backups within their project

### Encryption at Rest

MongoDB Atlas encrypts all data at rest using AES-256 encryption. Backups inherit the same encryption.

## Recovery Procedure

### Point-in-Time Recovery

MongoDB Atlas supports point-in-time recovery for dedicated clusters (M10+), allowing restoration to any second within the retention window.

### Manual Restore Procedure

If you need to restore from a backup:

1. **Log into MongoDB Atlas**
   - Navigate to your cluster
   - Click "Backup" in the left sidebar

2. **Initiate Restore**
   - Click "Restore"
   - Choose the snapshot date/time
   - Choose "Same Cluster" or "New Cluster" as the target

3. **Verify Before Production Use**
   - Never restore directly to production without first verifying
   - Use `scripts/verify-database.mjs` against a test database
   - Verify all collections, indexes, and document structures

### Database Restore Verification Script

A verification script is available at `scripts/verify-database.mjs`:

```
node scripts/verify-database.mjs <MONGODB_URI> [databaseName]
```

This script checks:
- All required collections exist
- All required indexes exist (including unique and TTL indexes)
- Document structures are valid
- Database connectivity works

**Never run verification scripts against production data.** Always use an isolated test database with a clearly separate database name.

## Backup Verification

To verify that backups are working:

1. **Check MongoDB Atlas Dashboard**
   - Navigate to your cluster
   - Click "Backup"
   - Verify snapshots are being created on schedule
   - Verify the most recent snapshot is within the expected window

2. **Perform Periodic Test Restores**
   - Restore a snapshot to a test cluster
   - Run `scripts/verify-database.mjs` against the test cluster
   - Verify application functionality against the restored database

## Recovery Time Objective (RTO)

- **Minor issues**: Restore from snapshot — typically under 1 hour
- **Major issues**: Point-in-time recovery — typically under 4 hours
- **Complete cluster loss**: Provision new cluster + restore — typically under 8 hours

## Recovery Point Objective (RPO)

- **Continuous backups**: Up to 1 hour of data loss (depending on configuration)
- **Manual snapshots**: Up to 24 hours (daily snapshot schedule)

## Important Warnings

1. **Never run restoration tests against production data**
2. **Never overwrite existing production collections**
3. **Never store database credentials in scripts or documentation**
4. **Do not assume a backup exists merely because documentation has been written** — verify regularly
5. **Do not delete production data during testing**

## Recommended Backup Schedule

For production deployments:

| Task | Frequency | Responsibility |
|------|-----------|----------------|
| Verify backup exists | Daily | Operations |
| Verify backup integrity | Weekly | Operations |
| Test restore to isolated DB | Monthly | Engineering |
| Review retention policy | Quarterly | Engineering/Operations |

## Related Documentation

- `docs/PHASE-14-PRODUCTION-OPERATIONS-BACKUP-AND-MAINTENANCE.md` — Phase 14 operational documentation
- `scripts/verify-database.mjs` — Database verification script
