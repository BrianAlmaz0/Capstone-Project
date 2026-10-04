import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSchedule } from '../scraper/scrape-cuny.js';

test('extracts CUNY Class and omits Status', () => {
  const html = `
    <table class="classinfo">
      <tbody>
        <tr>
          <td data-label="Class">CSCI 12700</td>
          <td data-label="Section">01-LEC Regular</td>
          <td data-label="DaysAndTimes">MoWe 10:00AM - 11:15AM</td>
          <td data-label="Room">North Bldg 1001</td>
          <td data-label="Instructor">Ada Lovelace</td>
          <td data-label="Instruction Mode">In Person</td>
          <td data-label="Meeting Dates">08/28/2026 - 12/21/2026</td>
          <td data-label="Status">Open</td>
          <td data-label="Course Topic">Introduction to Computer Science</td>
        </tr>
      </tbody>
    </table>
  `;

  const [section] = parseSchedule(html, {
    value: 'CSCI',
    label: 'Computer Science',
  });

  assert.equal(section.classNumber, 'CSCI 12700');
  assert.equal(Object.hasOwn(section, 'status'), false);
  assert.equal(section.room, 'North Bldg 1001');
});
