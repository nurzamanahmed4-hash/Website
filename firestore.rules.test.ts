/**
 * Automated Security Rules Verification Suite (Dirty Dozen Payloads)
 * Verifies that all 12 adversarial payloads defined in security_spec.md
 * are rejected with PERMISSION_DENIED by firestore.rules.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  collection: string;
  docId: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email: string;
    email_verified: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TEST_CASES: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation on Registration',
    collection: 'users',
    docId: 'user123',
    operation: 'create',
    auth: { uid: 'user123', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'user123',
      displayName: 'Attacker',
      email: 'attacker@example.com',
      role: 'super_admin',
      blocked: false,
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email Spoofing Without Verification',
    collection: 'content',
    docId: 'item1',
    operation: 'create',
    auth: { uid: 'spoof1', email: 'nurzamanahmed4@gmail.com', email_verified: false },
    payload: {
      title: 'Spoofed Item',
      slug: 'spoofed-item',
      type: 'prompt',
      category: 'AI Portrait',
      tags: ['ai'],
      description: 'Test',
      status: 'published',
      featured: false,
      trending: false,
      viewsCount: 0,
      downloadsCount: 0,
      authorId: 'spoof1',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII Lateral Read on Users Collection',
    collection: 'users',
    docId: 'userB',
    operation: 'get',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Bookmark',
    collection: 'bookmarks',
    docId: 'bm1',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      userId: 'userA',
      contentId: 'item1',
      contentTitle: 'Sample',
      contentType: 'prompt',
      createdAt: 'SERVER_TIMESTAMP',
      isVerified: true, // Ghost field rejected by hasOnly
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Draft Content Leak to Unauthenticated Visitor',
    collection: 'content',
    docId: 'draft1',
    operation: 'get',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning Attack',
    collection: 'bookmarks',
    docId: 'bad$id!@#',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      userId: 'userA',
      contentId: 'item1',
      contentTitle: 'Sample',
      contentType: 'prompt',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unbounded Tag Array Attack (>10 tags)',
    collection: 'content',
    docId: 'item2',
    operation: 'create',
    auth: { uid: 'admin1', email: 'nurzamanahmed4@gmail.com', email_verified: true },
    payload: {
      title: 'Overflow Tags',
      slug: 'overflow-tags',
      type: 'prompt',
      category: 'AI Portrait',
      tags: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'],
      description: 'Too many tags',
      status: 'published',
      featured: false,
      trending: false,
      viewsCount: 0,
      downloadsCount: 0,
      authorId: 'admin1',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Timestamp Forgery on Comment',
    collection: 'comments',
    docId: 'c1',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      contentId: 'item1',
      userId: 'userA',
      authorName: 'User A',
      body: 'Forged timestamp',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Identity Spoofing in Bookmark',
    collection: 'bookmarks',
    docId: 'bm2',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      userId: 'userB',
      contentId: 'item1',
      contentTitle: 'Sample',
      contentType: 'prompt',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unauthorized APK URL Mutation by Non-Admin',
    collection: 'content',
    docId: 'apk1',
    operation: 'update',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      downloadUrl: 'https://malicious.example.com/payload.apk',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immortal Field Mutation on User Profile',
    collection: 'users',
    docId: 'userA',
    operation: 'update',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      uid: 'userA',
      displayName: 'User A',
      email: 'usera@example.com',
      role: 'super_admin',
      blocked: false,
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Contact Message Spoofing / Pre-Resolved Status',
    collection: 'contact_messages',
    docId: 'msg1',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: {
      senderId: 'userA',
      name: 'User A',
      email: 'usera@example.com',
      subject: 'Test',
      category: 'general',
      message: 'Hello',
      status: 'resolved', // Must be 'open' on create
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
