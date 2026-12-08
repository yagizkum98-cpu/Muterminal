import { createCore } from './core.cjs';
import * as database from './database';
import * as challenge from './challenge';
import * as trace from './trace';
import * as traceAccess from './trace-access';
import * as traceControls from './trace-controls';
import * as mobileAccess from './mobile-access';
import * as features from './features';
import * as notifications from './notifications';
import * as shelfLists from './shelf-lists';
import * as storeOperations from './store-operations';
import * as subscriptions from './subscriptions';
import * as contact from './contact';
import * as payments from './payments';
import * as company from './company';

export const { getSession, serveApi, ensurePilotAccounts } = createCore(database, challenge, features, trace, traceAccess, traceControls, mobileAccess, notifications, { ...storeOperations, ...shelfLists }, subscriptions, contact, payments, company);
