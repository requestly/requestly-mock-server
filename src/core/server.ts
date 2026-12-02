import express, { Request, Response, Express } from "express";
import cors from "cors";

import MockServerHandler from "./common/mockHandler";
import { Config } from "../interfaces/config";
import storageService from "../services/storageService";
import { MockServerResponse } from "../types";
import { HarMiddleware } from "../middlewares/har";
import { cleanupPath } from "./utils";
import { redactQueryParams } from "./utils/redact";
import { DEFAULT_MAX_LATENCY } from "./utils/mockProcessor";
import { applySecurityHeaders, toServableMockResponse } from "./utils/responseHeaders";
import { getServerMockResponse } from "./utils/mockServerResponseHelper";
import { HttpStatusCode } from "../enums/mockServerResponse";

interface MockServerOptions {
    port: number;
    pathPrefix: string;
    storageConfig: Config;
    // Upper bound for a mock response's latency, in ms. Defaults to 5000.
    maxLatency: number;
}

/* To make the constructor options optional except for storageConfig */
type MockServerConstructorOptions = Pick<MockServerOptions, 'storageConfig'> & Partial<MockServerOptions>;

class MockServer {
    serverOptions: MockServerOptions;
    app: Express

    constructor (options: MockServerConstructorOptions) {
        this.serverOptions = {
            storageConfig: options.storageConfig,
            port: options.port ?? 3000,
            pathPrefix: options.pathPrefix ?? "",
            maxLatency: options.maxLatency ?? DEFAULT_MAX_LATENCY,
        };


        this.app = this.setup();
    }

    start = () => {
        this.app.listen(this.serverOptions.port, () => {
            console.log(`Mock Server Listening on port ${this.serverOptions.port}`);
        })
    }

    setup = (): Express => {
        this.initStorageService();

        const app = express();

        // Use middleware to parse `application/json` and `application/x-www-form-urlencoded` body data
        app.use(express.json());
        app.use(express.urlencoded({ extended: true }));

        app.use(HarMiddleware);
    
        app.use((_, res, next) => {
            res.set({
                "cache-control": "no-store",
                "X-Robots-Tag": "noindex",
            });
            next();
        });
    
        app.use(cors({
            origin: true,
            exposedHeaders: "*",
            methods: "*",
            credentials: true,
            preflightContinue: false,
            optionsSuccessStatus: 200,
        }));
    
        // pathPrefix to handle /mockv2 prefix in cloud functions
        const regex = new RegExp(`${this.serverOptions.pathPrefix}\/(.+)`);
        app.all(regex, async (req: Request, res: Response) => {
            console.log(`Initial Request`);
            console.log(`Path: ${req.path}`);
            console.log(`Query Params: ${JSON.stringify(redactQueryParams(req.query))}`);
    
            // Stripping URL prefix
            if(req.path.indexOf(this.serverOptions.pathPrefix) === 0) {
                console.log(`Stripping pathPrefix: ${this.serverOptions.pathPrefix}`);
                Object.defineProperty(req, 'path', {
                    value: cleanupPath(req.path.slice(this.serverOptions.pathPrefix.length)),
                    writable: true
                });
                console.log(`Path after stripping prefix and cleanup: ${req.path}`);
            }
    
            // Express 4 doesn't handle a rejected promise from an async route:
            // the request never gets a response and the process exits on the
            // unhandled rejection. A mock that can't be served (for example a
            // refused template, or a storage error) gets a 500 instead.
            let mockResponse: MockServerResponse;
            try {
                mockResponse = await MockServerHandler.handleEndpoint(req, {
                    maxLatency: this.serverOptions.maxLatency,
                });
            } catch (error) {
                console.error(`Mock request failed: ${error instanceof Error ? error.message : "unknown error"}`);
                mockResponse = getServerMockResponse(HttpStatusCode.INTERNAL_SERVER_ERROR);
            }
            console.debug("[Debug] Final Mock Response", mockResponse);

            res.locals.rq_metadata = mockResponse.metadata;
            const servableResponse = toServableMockResponse(mockResponse);
            res.status(servableResponse.statusCode).set(servableResponse.headers);
            applySecurityHeaders(res);
            return res.send(servableResponse.body);
        });
    
        return app;
    }

    initStorageService = () => {
        storageService.setConfig(this.serverOptions.storageConfig);
    }
}

export default MockServer;
