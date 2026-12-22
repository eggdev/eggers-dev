import publicAssets from '@/dist/server/public-assets.json';
import { createWorkerHandler } from '@/lib/worker-handler';

export default createWorkerHandler(publicAssets);
