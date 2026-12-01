const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function sheet(values) {
  return {
    getName: () => 'fixture',
    getLastRow: () => values.length,
    getLastColumn: () => values[0].length,
    getRange: (row, column, height = 1, width = 1) => ({
      getValues: () => values.slice(row - 1, row - 1 + height)
        .map(cells => cells.slice(column - 1, column - 1 + width))
    })
  };
}

function setup({ assignments, teachers } = {}) {
  const effects = [];
  const staff = teachers || [['Teacher One', 'tutor@example.cat']];
  const workload = {
    carrecs: sheet(assignments || [
      ['carrec', 'hores lectives', 'nom en horaris', 'asignado?'],
      ['Tutoria 1ESO A', 1, 'TUT_FAMILIES', 'Teacher One'],
      ['Tutoria 1ESO B', 1, 'TUT_FAMILIES', 'Teacher Two'],
      ['Coord. 1ESO', 3, 'CARREC', 'Teacher Three']
    ]),
    professors: sheet([Array(17).fill('header'), ...staff.map(([name, email]) => {
      const row = Array(17).fill('');
      row[11] = email;
      row[16] = name;
      return row;
    })])
  };
  const context = vm.createContext({});
  for (const file of ['Config.js', 'Database.js', 'AccessControl.js', 'StudentRegistry.js', 'Panel.js', 'TutorNotification.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), context);
  }
  const readCourseConfig = context.getNewStudentConfigByCourse_;
  Object.assign(context, {
    openLogicalTableSpreadsheet_: name => {
      assert.equal(name, 'Càrrega lectiva');
      return { getSheetByName: name => workload[name] };
    },
    requireAdmin_: () => {},
    logPanelStep_: () => {},
    logPanelError_: () => {},
    normalizeInstitutionalEmail_: email => email,
    getStudentContextByRow_: () => ({ student: { id: 'student', level: '1r ESO', name: 'Student' }, contacts: [] }),
    sanitizeEditableContacts_: () => [],
    dinantiaListGroups_: () => [{ id: 'class-a', tag: '1r ESO A' }],
    getNewStudentConfigByCourse_: () => ({ emailCoord: 'coord@example.cat', emailDigi: 'digital@example.cat' }),
    validateStudentForCreation_: () => {},
    prepareStudentRegistryCreation_: () => ({ className: '1r ESO A' }),
    updateContactRows_: () => effects.push('contacts'),
    createGoogleStudentUser_: () => { effects.push('google'); return { id: 'google-id' }; },
    createDinantiaStudent_: () => effects.push('dinantia'),
    createStudentRegistryRow_: () => { effects.push('registry'); return { className: '1r ESO A' }; },
    buildStudentCreatedNotificationBody_: () => 'Notification fixture',
    MailApp: { sendEmail: email => effects.push(email) },
    setCellByHeader_: () => effects.push('managed')
  });
  return { context, effects, readCourseConfig };
}

test('all supported classes map to the supplied tutor role naming', () => {
  const { context: c } = setup();
  for (const [year, ordinal] of [[1, 'r'], [2, 'n'], [3, 'r'], [4, 't']]) {
    for (const letter of 'ABCDEF') {
      assert.equal(c.getStudentClassTutorRole_(`${year}${ordinal} ESO ${letter}`), `Tutoria ${year}ESO ${letter}`);
    }
  }
  for (const [year, ordinal] of [[1, 'r'], [2, 'n']]) {
    for (const letter of 'ABC') {
      assert.equal(c.getStudentClassTutorRole_(`BATX ${year}${ordinal} ${letter}`), `Tutoria ${year}BAT ${letter}`);
    }
    for (const [group, role] of [['SMX', 'SMX'], ['PCC', 'PCC'], ['AC', 'AACC']]) {
      assert.equal(c.getStudentClassTutorRole_(`${group} ${year}${ordinal}`), `Tutoria ${role}${year}`);
    }
  }
  assert.equal(c.getStudentClassTutorRole_('PFI'), 'Tutoria PFI');
  assert.throws(() => c.getStudentClassTutorRole_('1r ESO'), /carrec de tutoria/);
});

test('selected class is detected among electives and resolves only its tutor', () => {
  const { context: c } = setup();
  const className = c.resolveStudentRegistryClass_(c.getStudentRegistryPlacement_('1r ESO'),
    ['elective', 'class-a'], [{ id: 'elective', tag: 'Francès' }, { id: 'class-a', tag: '1r ESO A' }]);
  assert.deepEqual(Array.from(c.getStudentClassTutorEmails_(className)), ['tutor@example.cat']);
});

test('header positions, role spacing and teacher accents/case are tolerated', () => {
  const { context: c } = setup({ assignments: [
    ['asignado?', 'CÀRREC'], ['  Àlex Example  ', ' TUTORIA  1ESO A ']
  ], teachers: [['alex example', ' TUTOR@EXAMPLE.CAT ']] });
  assert.deepEqual(Array.from(c.getStudentClassTutorEmails_('1r  ESO a')), ['tutor@example.cat']);
});

test('all assigned co-tutors resolve and duplicate addresses are removed', () => {
  const { context: c } = setup({ assignments: [
    ['carrec', 'asignado?'], ['Tutoria 1ESO A', 'Teacher One, Teacher Two, Teacher One']
  ], teachers: [['Teacher One', 'one@example.cat'], ['Teacher Two', 'two@example.cat']] });
  assert.deepEqual(Array.from(c.getStudentClassTutorEmails_('1r ESO A')), ['one@example.cat', 'two@example.cat']);
});

for (const [label, options, expected] of [
  ['missing tutor role', { assignments: [['carrec', 'asignado?'], ['Tutoria 1ESO B', 'Teacher One']] }, /cap tutor assignat/],
  ['unassigned tutor', { assignments: [['carrec', 'asignado?'], ['Tutoria 1ESO A', '']] }, /cap tutor assignat/],
  ['missing staff email', { teachers: [['Teacher One', '']] }, /unic correu/],
  ['unmatched teacher', { teachers: [['Other Teacher', 'other@example.cat']] }, /unic correu/],
  ['ambiguous staff email', { teachers: [['Teacher One', 'one@example.cat'], ['Teacher One', 'two@example.cat']] }, /unic correu/],
  ['invalid staff email', { teachers: [['Teacher One', 'invalid']] }, /no es valid/],
  ['one missing co-tutor', { assignments: [['carrec', 'asignado?'], ['Tutoria 1ESO A', 'Teacher One, Missing Teacher']] }, /unic correu/]
]) {
  test(`${label} stops full creation before any writes or email`, () => {
    const { context: c, effects } = setup(options);
    assert.throws(() => c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] }), expected);
    assert.deepEqual(effects, []);
  });
}

test('full creation adds tutor to To and sends once before marking managed', () => {
  const { context: c, effects } = setup();
  assert.equal(c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] }).ok, true);
  assert.deepEqual(effects.slice(0, 4), ['contacts', 'google', 'dinantia', 'registry']);
  assert.equal(effects[4].to, 'equip_directiu@iernestlluch.cat,secretaria@iernestlluch.cat,coord@example.cat,digital@example.cat,tutor@example.cat');
  assert.equal(effects[5], 'managed');
  assert.equal(effects.length, 6);
});

test('a tutor already receiving the email as coordinator appears only once', () => {
  const { context: c, effects } = setup({ teachers: [['Teacher One', 'COORD@example.cat']] });
  c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] });
  assert.equal(effects[4].to.split(',').filter(email => email === 'coord@example.cat').length, 1);
});

for (const group of [
  { id: 'ACO', name: 'Other label' },
  { id: 'welcome-group', name: "Aula d'acollida" },
  { id: 'welcome-group', name: 'Aula d’acollida' },
  { id: 'welcome-group', tag: 'aco' }
]) {
  test(`selected Aula d'acollida adds Borja alongside the class tutor (${JSON.stringify(group)})`, () => {
    const { context: c, effects } = setup();
    c.dinantiaListGroups_ = () => [{ id: 'class-a', tag: '1r ESO A' }, group];
    c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a', group.id] });
    const recipients = effects[4].to.split(',');
    assert.ok(recipients.includes('borjadonet@iernestlluch.cat'));
    assert.ok(recipients.includes('tutor@example.cat'));
  });
}

test('an available but unselected ACO group does not add Borja', () => {
  const { context: c, effects } = setup();
  c.dinantiaListGroups_ = () => [{ id: 'class-a', tag: '1r ESO A' }, { id: 'ACO', name: "Aula d'acollida" }];
  c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] });
  assert.ok(!effects[4].to.split(',').includes('borjadonet@iernestlluch.cat'));
});

test('ACO does not replace the main class and Borja is deduplicated when also the tutor', () => {
  const { context: c, effects } = setup({ teachers: [['Teacher One', 'borjadonet@iernestlluch.cat']] });
  const groups = [{ id: 'class-a', tag: '1r ESO A' }, { id: 'ACO', name: "Aula d'acollida" }];
  c.dinantiaListGroups_ = () => groups;
  assert.equal(c.resolveStudentRegistryClass_(c.getStudentRegistryPlacement_('1r ESO'), ['class-a', 'ACO'], groups), '1r ESO A');
  c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a', 'ACO'] });
  assert.equal(effects[4].to.split(',').filter(email => email === 'borjadonet@iernestlluch.cat').length, 1);
});

function setupCourseConfig(emailOri) {
  const fixture = setup();
  const c = fixture.context;
  const openWorkload = c.openLogicalTableSpreadsheet_;
  const configSheet = sheet([
    ['email_ori', 'courses', 'email_digi', 'email_coord'],
    ['other@example.cat', '2n ESO', 'other-digi@example.cat', 'other-coord@example.cat'],
    [emailOri, '1r ESO', 'digital@example.cat', 'coord@example.cat']
  ]);
  c.openLogicalTableSpreadsheet_ = name => name === 'Dinantia'
    ? { getSheetByName: name => { assert.equal(name, 'new_student_config'); return configSheet; } }
    : openWorkload(name);
  c.getNewStudentConfigByCourse_ = fixture.readCourseConfig;
  return fixture;
}

test('email_ori is read by header for the matching course and added to To', () => {
  const { context: c, effects } = setupCourseConfig(' ORIENTACIO@EXAMPLE.CAT ');
  c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] });
  assert.equal(effects[4].to, 'equip_directiu@iernestlluch.cat,secretaria@iernestlluch.cat,coord@example.cat,digital@example.cat,orientacio@example.cat,tutor@example.cat');
});

test('blank email_ori is skipped and duplicate recipients are removed', () => {
  for (const email of ['', 'COORD@example.cat']) {
    const { context: c, effects } = setupCourseConfig(email);
    c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] });
    assert.equal(effects[4].to, 'equip_directiu@iernestlluch.cat,secretaria@iernestlluch.cat,coord@example.cat,digital@example.cat,tutor@example.cat');
  }
});

test('invalid email_ori stops full creation before any writes or emails', () => {
  const { context: c, effects } = setupCourseConfig('invalid-address');
  assert.throws(() => c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] }), /email_ori/);
  assert.deepEqual(effects, []);
});

test('all routing rules combine in one email with the correct course and tutor', () => {
  const { context: c, effects } = setupCourseConfig('orientacio@example.cat');
  c.dinantiaListGroups_ = () => [{ id: 'class-a', tag: '1r ESO A' }, { id: 'ACO', name: "Aula d'acollida" }];
  c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a', 'ACO'] });
  assert.equal(effects[4].to, 'equip_directiu@iernestlluch.cat,secretaria@iernestlluch.cat,coord@example.cat,digital@example.cat,orientacio@example.cat,tutor@example.cat,borjadonet@iernestlluch.cat');
  assert.equal(effects.filter(effect => typeof effect === 'object').length, 1);
});

test('missing course configuration stops before any writes or emails', () => {
  const { context: c, effects } = setupCourseConfig('orientacio@example.cat');
  c.getStudentContextByRow_ = () => ({ student: { id: 'student', level: 'Missing course' }, contacts: [] });
  assert.throws(() => c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] }), /No hi ha configuracio/);
  assert.deepEqual(effects, []);
});

test('missing email_ori header stops before any writes or emails', () => {
  const { context: c, effects, readCourseConfig } = setup();
  c.getNewStudentConfigByCourse_ = readCourseConfig;
  c.openLogicalTableSpreadsheet_ = () => ({ getSheetByName: () => sheet([
    ['courses', 'email_coord', 'email_digi'], ['1r ESO', 'coord@example.cat', 'digital@example.cat']
  ]) });
  assert.throws(() => c.createStudentAccounts({ rowNumber: 2, institutionalEmail: 'student@example.cat', groupIds: ['class-a'] }), /Required header.*email_ori/);
  assert.deepEqual(effects, []);
});
