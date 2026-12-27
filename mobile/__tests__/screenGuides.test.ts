import fs from 'fs';
import path from 'path';
import { guideFor } from '../src/components/tour/guides';

it.each(['admin', 'teacher', 'student', 'auth'])(
  'has instructions for every %s screen after intro',
  (role) => {
    const directory = path.resolve(__dirname, '../app/(' + role + ')');
    for (const name of fs.readdirSync(directory, {
      recursive: true,
    }) as string[]) {
      if (!name.endsWith('.tsx') || /(_layout|intro)\.tsx/.test(name)) continue;
      const guide = guideFor(role, path.basename(name, '.tsx'));
      expect({ name, covered: !!guide && guide.length >= 2 }).toEqual({
        name,
        covered: true,
      });
    }
  },
);
