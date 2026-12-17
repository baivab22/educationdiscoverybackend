
import { mongooseDatabase } from '../config/database.config.js';
import Degree from '../models/degree/Degree.model.js';

const run = async () => {
    await mongooseDatabase.authenticate();
    const degrees = await Degree.findAll({ limit: 5 });
    console.log('Degrees found:', JSON.stringify(degrees, null, 2));
    await mongooseDatabase.close();
};
run();
