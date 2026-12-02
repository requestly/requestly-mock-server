import { HttpStatusCode } from "../../enums/mockServerResponse";
import { MockServerResponse } from "../../types";

export const getServerMockResponse = (statusCode: HttpStatusCode): MockServerResponse => {
    switch(statusCode) {
        case HttpStatusCode.NOT_FOUND:
            return {
                statusCode,
                headers: {},
                body: "Mock Not Found",
            }    
        case HttpStatusCode.UNAUTHORIZED:
            return {
                statusCode,
                headers: {},
                body: "Unauthorized, please check if you have access to this route or append a x-password query-param to your URL",
            }
        case HttpStatusCode.INTERNAL_SERVER_ERROR:
            return {
                statusCode,
                headers: {},
                body: "Mock could not be served",
            }
    }

    return {
        statusCode,
        headers: {},
        body: "",
    };
}