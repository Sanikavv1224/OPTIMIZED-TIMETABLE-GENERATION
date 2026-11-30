import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { DAY_ORDER, shortDay } from './format.js';
import { buildGrid } from './timetable.js';

const PDFDocument = jsPDF?.default || jsPDF;
const renderAutoTable = autoTable?.default || autoTable;

const COLLEGE_NAME = 'MALNAD COLLEGE OF ENGINEERING, HASSAN';
const COLLEGE_SUB = '(An Autonomous Institution Affiliated to VTU, Belagavi)';
const DEPARTMENT_NAME = 'DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING';

/**
 * Format entry details for grid cells
 */
function formatCellContent(entry) {
  if (!entry) return '—';
  const group = entry.electiveGroup ? `[${entry.electiveGroup}] ` : '';
  const subCode = entry.subject?.subjectCode || '';
  const subName = entry.subject?.subjectName || '';
  const faculty = entry.faculty?.name || '';
  const room = entry.classroom?.roomName || entry.classroom?.roomId || '';

  const parts = [];
  if (subCode) parts.push(`${group}${subCode}`);
  if (subName) parts.push(subName.length > 24 ? subName.slice(0, 22) + '...' : subName);
  if (faculty) parts.push(`Faculty: ${faculty}`);
  if (room) parts.push(`[${room}]`);

  return parts.join('\n');
}

/**
 * Gather unique courses and assigned faculty for a given section's entries
 */
function extractCourseFacultyList(sectionEntries) {
  const map = new Map();
  sectionEntries.forEach((e) => {
    if (!e.subject) return;
    const baseCode = e.subject.subjectCode;
    const displayCode = e.electiveGroup ? `${baseCode} [${e.electiveGroup}]` : baseCode;
    const key = e.electiveGroup ? `${baseCode}|${e.electiveGroup}` : baseCode;
    if (!map.has(key)) {
      map.set(key, {
        code: displayCode,
        name: e.subject.subjectName || '',
        type: e.electiveGroup
          ? 'Elective'
          : (e.subject.subjectType || (e.subject.requiresLab ? 'practical' : 'theory')),
        faculty: new Set(),
        rooms: new Set(),
      });
    }
    const item = map.get(key);
    if (e.faculty?.name) item.faculty.add(e.faculty.name);
    const roomName = e.classroom?.roomName || e.classroom?.roomId;
    if (roomName) item.rooms.add(roomName);
  });

  return Array.from(map.values())
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((item, idx) => ({
      slNo: idx + 1,
      code: item.code,
      name: item.name,
      type: item.type,
      faculty: Array.from(item.faculty).join(', ') || '—',
      rooms: Array.from(item.rooms).join(', ') || '—',
    }));
}

/**
 * EXPORT TO PDF
 * Generates a high quality landscape PDF for one section or all sections.
 */
export function exportTimetableToPdf({
  sections = [],
  entries = [],
  timeSlots = [],
  targetSection = null, // null means all sections
  semester = '5',
  academicYear = '2026-2027',
}) {
  const sectionsToExport = targetSection ? [targetSection] : sections;
  if (!sectionsToExport.length) {
    throw new Error('No sections available for export.');
  }

  const doc = new PDFDocument({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  sectionsToExport.forEach((sec, index) => {
    if (index > 0) doc.addPage('a4', 'landscape');

    const secEntries = entries.filter((e) => {
      const eSecId = typeof e.section === 'object' && e.section !== null ? e.section._id : e.section;
      const eSecCode = typeof e.section === 'object' && e.section !== null ? e.section.sectionId : '';
      return eSecId === sec._id || eSecCode === sec.sectionId;
    });

    const { days, rows } = buildGrid(timeSlots, secEntries);
    const semNum = sec.semester || semester;
    const acYear = sec.academicYear || academicYear;
    const secName = sec.sectionId || sec.sectionName || 'Section';

    // Page Header
    let currentY = 32;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(30, 58, 138); // Deep Navy
    doc.text(COLLEGE_NAME, 421, currentY, { align: 'center' });

    currentY += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(COLLEGE_SUB, 421, currentY, { align: 'center' });

    currentY += 15;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(31, 41, 55);
    doc.text(DEPARTMENT_NAME, 421, currentY, { align: 'center' });

    currentY += 15;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(37, 99, 235);
    doc.text(`CLASS TIMETABLE — SEMESTER ${semNum} (SECTION ${secName})`, 421, currentY, { align: 'center' });

    // Meta bar
    currentY += 8;
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(35, currentY, 772, 20, 3, 3, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Academic Year: ${acYear}`, 48, currentY + 13);
    doc.text(`Semester: ${semNum}th Semester`, 250, currentY + 13);
    doc.text(`Section: ${secName} (${sec.studentCount || 60} students)`, 430, currentY + 13);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')}`, 680, currentY + 13);

    currentY += 28;

    // Build Table Head & Body
    const tableHead = [['Time / Period', ...days.map((d) => d.toUpperCase())]];
    const tableBody = [];

    rows.forEach((row) => {
      if (row.type === 'tea') {
        tableBody.push([
          { content: `${row.start} - ${row.end}\n(Tea Break)`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [254, 243, 199] } },
          {
            content: '☕ TEA BREAK (10:30 AM – 11:00 AM)',
            colSpan: days.length,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fillColor: [254, 243, 199], // light amber
              textColor: [146, 64, 14],   // dark amber
              fontSize: 9,
            },
          },
        ]);
      } else if (row.type === 'lunch') {
        const hasSat = days.includes('Saturday');
        if (hasSat) {
          tableBody.push([
            { content: `${row.start} - ${row.end}\n(Lunch Break)`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [220, 252, 231] } },
            {
              content: '🍴 LUNCH BREAK (1:00 PM – 2:00 PM)',
              colSpan: days.length - 1,
              styles: {
                halign: 'center',
                valign: 'middle',
                fontStyle: 'bold',
                fillColor: [220, 252, 231], // light emerald
                textColor: [6, 95, 70],    // dark emerald
                fontSize: 9,
              },
            },
            {
              content: '—',
              styles: {
                halign: 'center',
                valign: 'middle',
                fillColor: [249, 250, 251],
                textColor: [156, 163, 175],
                fontSize: 9,
              },
            },
          ]);
        } else {
          tableBody.push([
            { content: `${row.start} - ${row.end}\n(Lunch Break)`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [220, 252, 231] } },
            {
              content: '🍴 LUNCH BREAK (1:00 PM – 2:00 PM)',
              colSpan: days.length,
              styles: {
                halign: 'center',
                valign: 'middle',
                fontStyle: 'bold',
                fillColor: [220, 252, 231],
                textColor: [6, 95, 70],
                fontSize: 9,
              },
            },
          ]);
        }
      } else {
        // Teaching period
        const rowCells = [`${row.start} - ${row.end}`];
        days.forEach((day) => {
          const cell = row.cells ? row.cells[day] : null;
          const entriesList = cell?.entries && cell.entries.length > 0 ? cell.entries : (cell?.entry ? [cell.entry] : []);
          if (entriesList.length > 0) {
            rowCells.push(entriesList.map((e) => formatCellContent(e)).join('\n---\n'));
          } else if (cell && !cell.slotExists) {
            rowCells.push('—');
          } else {
            rowCells.push('');
          }
        });
        tableBody.push(rowCells);
      }
    });

    renderAutoTable(doc, {
      startY: currentY,
      margin: { left: 35, right: 35 },
      head: tableHead,
      body: tableBody,
      theme: 'grid',
      headStyles: {
        fillColor: [30, 58, 138],
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'center',
        valign: 'middle',
      },
      styles: {
        fontSize: 7.2,
        cellPadding: 3,
        overflow: 'linebreak',
        halign: 'center',
        valign: 'middle',
        lineColor: [203, 213, 225],
        lineWidth: 0.5,
      },
      columnStyles: {
        0: {
          cellWidth: 68,
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [30, 41, 59],
        },
      },
    });

    // Course Details reference table
    const courseList = extractCourseFacultyList(secEntries);
    if (courseList.length > 0) {
      const finalY = doc.lastAutoTable.finalY + 10;
      if (finalY < 510) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text('COURSE & FACULTY DETAILS:', 35, finalY);

        renderAutoTable(doc, {
          startY: finalY + 4,
          margin: { left: 35, right: 35 },
          head: [['#', 'Subject Code', 'Subject Name', 'Type', 'Assigned Faculty', 'Room / Lab']],
          body: courseList.map((c) => [c.slNo, c.code, c.name, c.type, c.faculty, c.rooms]),
          theme: 'grid',
          headStyles: {
            fillColor: [71, 85, 105],
            textColor: 255,
            fontSize: 7.5,
            fontStyle: 'bold',
            halign: 'left',
          },
          styles: {
            fontSize: 6.8,
            cellPadding: 2.5,
            valign: 'middle',
            lineColor: [226, 232, 240],
            lineWidth: 0.5,
          },
          columnStyles: {
            0: { cellWidth: 20, halign: 'center' },
            1: { cellWidth: 70, fontStyle: 'bold' },
            2: { cellWidth: 235 },
            3: { cellWidth: 55, halign: 'center' },
            4: { cellWidth: 235 },
            5: { cellWidth: 145 },
          },
        });
      }
    }

    // Page Footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Page ${index + 1} of ${sectionsToExport.length} · Malnad College of Engineering, Hassan · Department of Computer Science and Engineering`,
      421,
      585,
      { align: 'center' }
    );
  });

  // Meaningful filename
  const filename = targetSection
    ? `MCE_CSE_Sem${targetSection.semester || semester}_Sec${targetSection.sectionId || 'Section'}_Timetable.pdf`
    : `MCE_CSE_Sem${semester}_All_Sections_Timetable.pdf`;

  doc.save(filename);
  return filename;
}

/**
 * EXPORT TO EXCEL (.xlsx)
 * Generates a workbook containing structured worksheets for selected or all sections.
 */
export function exportTimetableToExcel({
  sections = [],
  entries = [],
  timeSlots = [],
  targetSection = null, // null means all sections
  semester = '5',
  academicYear = '2026-2027',
}) {
  const sectionsToExport = targetSection ? [targetSection] : sections;
  if (!sectionsToExport.length) {
    throw new Error('No sections available for export.');
  }

  const wb = XLSX.utils.book_new();

  sectionsToExport.forEach((sec) => {
    const secEntries = entries.filter((e) => {
      const eSecId = typeof e.section === 'object' && e.section !== null ? e.section._id : e.section;
      const eSecCode = typeof e.section === 'object' && e.section !== null ? e.section.sectionId : '';
      return eSecId === sec._id || eSecCode === sec.sectionId;
    });

    const { days, rows } = buildGrid(timeSlots, secEntries);
    const semNum = sec.semester || semester;
    const acYear = sec.academicYear || academicYear;
    const secName = sec.sectionId || sec.sectionName || 'Section';

    const sheetData = [];

    // Header block
    sheetData.push([COLLEGE_NAME]);
    sheetData.push([COLLEGE_SUB]);
    sheetData.push([DEPARTMENT_NAME]);
    sheetData.push([`CLASS TIMETABLE — SEMESTER ${semNum} | SECTION ${secName}`]);
    sheetData.push([`Academic Year: ${acYear}`, '', `Semester: ${semNum}`, '', `Section: ${secName}`, '', `Generated: ${new Date().toLocaleDateString('en-GB')}`]);
    sheetData.push([]); // blank separator

    // Table Header
    const headerRowIdx = sheetData.length;
    sheetData.push(['Time / Period', ...days]);

    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: days.length } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: days.length } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: days.length } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: days.length } },
    ];

    // Rows
    rows.forEach((row) => {
      const curRowIdx = sheetData.length;
      if (row.type === 'tea') {
        const breakRow = [`${row.start} - ${row.end}`];
        for (let i = 0; i < days.length; i += 1) {
          breakRow.push('TEA BREAK (10:30 AM – 11:00 AM)');
        }
        sheetData.push(breakRow);
        merges.push({ s: { r: curRowIdx, c: 1 }, e: { r: curRowIdx, c: days.length } });
      } else if (row.type === 'lunch') {
        const breakRow = [`${row.start} - ${row.end}`];
        const hasSat = days.includes('Saturday');
        const lunchDaysCount = hasSat ? days.length - 1 : days.length;
        for (let i = 0; i < lunchDaysCount; i += 1) {
          breakRow.push('LUNCH BREAK (1:00 PM – 2:00 PM)');
        }
        if (hasSat) {
          breakRow.push('—');
          merges.push({ s: { r: curRowIdx, c: 1 }, e: { r: curRowIdx, c: days.length - 1 } });
        } else {
          merges.push({ s: { r: curRowIdx, c: 1 }, e: { r: curRowIdx, c: days.length } });
        }
        sheetData.push(breakRow);
      } else {
        const rowCells = [`${row.start} - ${row.end}`];
        days.forEach((day) => {
          const cell = row.cells ? row.cells[day] : null;
          const entriesList = cell?.entries && cell.entries.length > 0 ? cell.entries : (cell?.entry ? [cell.entry] : []);
          if (entriesList.length > 0) {
            const formatted = entriesList
              .map((e) => {
                const grp = e.electiveGroup ? `[${e.electiveGroup}] ` : '';
                const subCode = e.subject?.subjectCode || '';
                const subName = e.subject?.subjectName || '';
                const fac = e.faculty?.name || '';
                const rm = e.classroom?.roomName || e.classroom?.roomId || '';
                return `${grp}${subCode} - ${subName} (${fac}) [${rm}]`;
              })
              .join(' | ');
            rowCells.push(formatted);
          } else if (cell && !cell.slotExists) {
            rowCells.push('—');
          } else {
            rowCells.push('');
          }
        });
        sheetData.push(rowCells);
      }
    });

    // Blank row
    sheetData.push([]);
    sheetData.push(['COURSE & FACULTY DETAILS']);
    sheetData.push(['Sl No', 'Subject Code', 'Subject Name', 'Type', 'Assigned Faculty', 'Room / Lab']);

    const courseList = extractCourseFacultyList(secEntries);
    courseList.forEach((c) => {
      sheetData.push([c.slNo, c.code, c.name, c.type, c.faculty, c.rooms]);
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    // Column widths
    ws['!cols'] = [
      { wch: 18 }, // Time column
      ...days.map(() => ({ wch: 28 })), // Day columns
    ];

    ws['!merges'] = merges;

    const sheetName = sec.sectionId ? sec.sectionId.replace(/[^a-zA-Z0-9_-]/g, '') : `Sem${semNum}_Sec`;
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  });

  const filename = targetSection
    ? `MCE_CSE_Sem${targetSection.semester || semester}_Sec${targetSection.sectionId || 'Section'}_Timetable.xlsx`
    : `MCE_CSE_Sem${semester}_All_Sections_Timetable.xlsx`;

  XLSX.writeFile(wb, filename);
  return filename;
}
