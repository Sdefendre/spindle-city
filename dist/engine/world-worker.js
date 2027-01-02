import { createHost } from './worldhost.js';

const handle = createHost((msg, transfer) => postMessage(msg, transfer));
onmessage = (e) => handle(e.data);
