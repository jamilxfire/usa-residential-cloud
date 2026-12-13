/**
 * @file firestore.rules.test.ts
 * @description Security Rules test suite covering the 12 adversarial ("Dirty Dozen") payloads
 * defined in security_spec.md for USA Residential Cloud.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_SECURITY_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Credit Wallet Attack',
    collection: 'users/{uid}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Customer attempts to set walletBalance higher than existing balance.',
  },
  {
    id: 2,
    name: 'Self-Promotion to Admin',
    collection: 'users/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin customer attempts to register with role: "admin".',
  },
  {
    id: 3,
    name: 'Price Tampering on VPS Order',
    collection: 'orders/{orderId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Customer submits priceUsd lower than packages/{packageId}.priceUsd.',
  },
  {
    id: 4,
    name: 'Unverified Location Order',
    collection: 'orders/{orderId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Customer attempts to order a VPS in a location with verified: false.',
  },
  {
    id: 5,
    name: 'Order Without Atomic Wallet Debit',
    collection: 'orders/{orderId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Customer creates an order without atomically deducting walletBalance via getAfter.',
  },
  {
    id: 6,
    name: 'Duplicate Payment Reference Replay',
    collection: 'depositRequests/{requestId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Customer reuses an already-claimed referenceKey in depositReferences.',
  },
  {
    id: 7,
    name: 'Self-Approve Deposit Request',
    collection: 'depositRequests/{requestId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Customer attempts to transition depositRequests status to approved.',
  },
  {
    id: 8,
    name: 'Inactive Payment Method Deposit',
    collection: 'depositRequests/{requestId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Customer submits a deposit request for an inactive method or out-of-bounds amount.',
  },
  {
    id: 9,
    name: 'Cross-Tenant Credential Theft',
    collection: 'vpsInstances/{vpsId}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Customer A attempts to read VPS credentials owned by Customer B.',
  },
  {
    id: 10,
    name: 'Immutable Ledger Tampering',
    collection: 'transactions/{txId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Any user attempts to modify or delete a completed transaction record.',
  },
  {
    id: 11,
    name: 'Email Spoofing Admin Bypass',
    collection: 'admins/{uid}',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Unverified email token matching admin email attempts privileged read.',
  },
  {
    id: 12,
    name: 'ID Poisoning & Shadow Field Injection',
    collection: 'tickets/{ticketId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Attacker injects invalid ID characters or undeclared shadow field.',
  },
];
