function getStudentClassTutorRole_(className) {
  const key = normalizeHeader_(className).replace(/\s+/g, ' ');
  let match = /^([1-4])(?:r|n|t) eso ([a-z])$/.exec(key);
  if (match) return 'Tutoria ' + match[1] + 'ESO ' + match[2].toUpperCase();

  match = /^batx ([12])(?:r|n) ([a-z])$/.exec(key);
  if (match) return 'Tutoria ' + match[1] + 'BAT ' + match[2].toUpperCase();

  match = /^(smx|pcc|ac) ([12])(?:r|n)$/.exec(key);
  if (match) {
    const course = match[1] === 'ac' ? 'AACC' : match[1].toUpperCase();
    return 'Tutoria ' + course + match[2];
  }

  if (key === 'pfi') return 'Tutoria PFI';

  throw new Error('No s ha pogut determinar el carrec de tutoria de la classe ' + cleanText_(className) + '.');
}

function getStudentClassTutorEmails_(className) {
  const role = getStudentClassTutorRole_(className);
  const sheet = getWorkloadCarrecsSheet_();
  const headers = requireHeaders_(sheet, ['carrec', 'asignado?']);
  const lastRow = sheet.getLastRow();
  const rows = lastRow < 2 ? [] : sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  const people = [];

  rows.forEach(function(row) {
    if (normalizeHeader_(row[headers.carrec]).replace(/\s+/g, ' ') !== normalizeHeader_(role)) return;
    splitAccessCommaList_(row[headers['asignado?']]).forEach(function(person) {
      people.push(person);
    });
  });

  if (!people.length) {
    throw new Error('No hi ha cap tutor assignat al carrec ' + role + ' de Carrega lectiva.');
  }

  const emails = [];
  people.forEach(function(person) {
    const matches = Object.keys(getEmailsForPeople_([person]));
    if (matches.length !== 1) {
      throw new Error('Cal un unic correu institucional per al tutor ' + person + ' (' + role + ') al full professors.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(matches[0])) {
      throw new Error('El correu institucional del tutor de ' + className + ' no es valid al full professors.');
    }
    emails.push(matches[0]);
  });
  return uniqueEmails_(emails);
}
