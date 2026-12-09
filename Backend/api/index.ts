/**
 * Vercel Function entry point. vercel.json rewrites every path here; the
 * original URL is preserved and routed inside src/app.ts.
 */
import { handleRequest } from '../src/app';

export const GET = handleRequest;
export const HEAD = handleRequest;
export const POST = handleRequest;
export const PUT = handleRequest;
export const PATCH = handleRequest;
export const DELETE = handleRequest;
export const OPTIONS = handleRequest;
