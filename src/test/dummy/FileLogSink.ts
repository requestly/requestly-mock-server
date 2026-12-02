import fs from 'fs';
import path from 'path';

import { ISink } from "../../interfaces/config";
import { Log } from "../../types";


export class FileLogSink implements ISink {
    // Every log file is written inside this directory (the working directory,
    // as before).
    private baseDir = path.resolve(process.cwd());

    sendLog = async (log: Log): Promise<void> => {
        // The mock id comes from the mock definition, so it is reduced to a
        // plain file name: a path in it can't make the write escape baseDir.
        const fileName = `${path.basename(String(log.mockId))}.log`;
        const filePath = path.resolve(this.baseDir, fileName);
        if (path.dirname(filePath) !== this.baseDir) {
            console.log("Refusing to dump log outside the log directory.");
            return;
        }

        const logLine = `${JSON.stringify(log.HarEntry)}\n`;
        try {
            await fs.promises.writeFile(filePath, logLine, { flag: 'a+' });
        } catch (err) {
            console.log("Error dumping log to file.");
            throw err;
        }
    }
}
