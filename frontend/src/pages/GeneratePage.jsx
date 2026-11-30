import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Clock, Play, Sparkles, Users, Zap, Save, CheckCircle2, UserCheck, X, Plus, GraduationCap, BookOpen } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { generateTimetable, saveTimetable, listResource, listTimetable } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, LoadingBlock, PageHeader, StatCard, useToast } from '../components/ui/index.js';
import { DAY_ORDER, formatNumber, formatMs, shortDay, errorMessage } from '../utils/format.js';

const STRATEGIES = [
  { value: 'greedy', title: 'Greedy', icon: Zap, desc: 'Fast. Builds a valid timetable by taking the first conflict-free option for each session.' },
  { value: 'genetic', title: 'Genetic Algorithm', icon: Sparkles, desc: 'Slower (can take up to about 10 s). Searches many timetables to use fewer rooms and reduce gaps.' },
];

// Elective configuration options for 7th Semester
const PE3_OPTIONS = [
  'Deep Learning',
  'Data Science',
  'Mobile Communications',
  'Software Testing',
  'High Performance Computing',
  'Bio Inspired System',
];

const PE4_OPTIONS = [
  { code: '23CS751', name: 'Pattern Recognition' },
  { code: '23CS752', name: 'Big Data Analytics' },
  { code: '23CS753', name: 'Cloud Computing' },
  { code: '23CS754', name: 'Green Computing' },
  { code: '23CS755', name: 'Natural Language Processing' },
  { code: '23CS756', name: 'Cyber Security' },
];

const OE2_OPTIONS = [
  { code: '23OECS71', name: 'Introduction to Data Science' },
  { code: '23OECS72', name: 'IoT and its Applications' },
  { code: '23OECS73', name: 'Introduction to Big Data' },
];

const DEFAULT_7TH_ELECTIVES = {
  'CSE-7A': { pe3: 'Deep Learning', pe4: '23CS751', oe2: '23OECS71' },
  'CSE-7B': { pe3: 'Data Science', pe4: '23CS752', oe2: '23OECS72' },
  'CSE-7C': { pe3: 'Mobile Communications', pe4: '23CS753', oe2: '23OECS73' },
};

const load = () =>
  Promise.all([
    listResource('sections'),
    listResource('timeslots'),
    listTimetable(),
    listResource('subjects'),
    listResource('faculty'),
  ]).then(([sections, timeSlots, entries, subjects, faculty]) => ({
    sections,
    timeSlots,
    entries,
    subjects: subjects || [],
    faculty: faculty || [],
  }));

export default function GeneratePage() {
  const { data, loading, error, reload } = useAsync(load, []);
  const toast = useToast();

  // Semester and section selection state (defaults to 5th semester to preserve existing workflow)
  const [selectedSemester, setSelectedSemester] = useState('5');
  const [sectionChoice, setSectionChoice] = useState('all');
  const [selected, setSelected] = useState([]);
  const hasInitializedSectionsRef = useRef(false);

  const [strategy, setStrategy] = useState('genetic');
  const [previewOnly, setPreviewOnly] = useState(false);
  const [replace, setReplace] = useState(true);
  const [running, setRunning] = useState(false);
  const [savingPreview, setSavingPreview] = useState(false);
  const [runError, setRunError] = useState(null);
  const [result, setResult] = useState(null); // { data, ms, saved }
  const [sectionFacultyAssignments, setSectionFacultyAssignments] = useState({});
  const [sectionElectives, setSectionElectives] = useState(DEFAULT_7TH_ELECTIVES);
  const [s5Electives, setS5Electives] = useState({
    'CSE-5A': {
      group1: { studentCount: 20, facultyId: '' },
      group2: { studentCount: 20, facultyId: '' },
      group3: { studentCount: 20, facultyId: '' },
    },
    'CSE-5B': {
      group1: { studentCount: 20, facultyId: '' },
      group2: { studentCount: 20, facultyId: '' },
      group3: { studentCount: 20, facultyId: '' },
    },
    'CSE-5C': {
      group1: { studentCount: 20, facultyId: '' },
      group2: { studentCount: 20, facultyId: '' },
      group3: { studentCount: 20, facultyId: '' },
    },
    'CSE-5D': {
      group1: { studentCount: 20, facultyId: '' },
      group2: { studentCount: 20, facultyId: '' },
      group3: { studentCount: 20, facultyId: '' },
    },
  });

  const handleElectiveChange = (sectionKey, electiveType, value) => {
    setSectionElectives((prev) => ({
      ...prev,
      [sectionKey]: {
        ...(prev[sectionKey] || DEFAULT_7TH_ELECTIVES[sectionKey] || {}),
        [electiveType]: value,
      },
    }));
  };

  const handleS5ElectiveChange = (sectionKey, groupKey, field, value) => {
    setS5Electives((prev) => {
      const secData = prev[sectionKey] || {
        group1: { studentCount: 20, facultyId: '' },
        group2: { studentCount: 20, facultyId: '' },
        group3: { studentCount: 20, facultyId: '' },
      };
      return {
        ...prev,
        [sectionKey]: {
          ...secData,
          [groupKey]: {
            ...secData[groupKey],
            [field]: value,
          },
        },
      };
    });
  };

  // Dynamic sections filtered by the selected semester from the loaded database records
  const semesterSections = useMemo(() => {
    if (!data?.sections || !selectedSemester) return [];
    return data.sections.filter((s) => Number(s.semester) === Number(selectedSemester));
  }, [data?.sections, selectedSemester]);

  // Synchronize selected section IDs on initial data load
  useEffect(() => {
    if (!data?.sections || hasInitializedSectionsRef.current) return;
    hasInitializedSectionsRef.current = true;
    const matching = data.sections.filter((s) => Number(s.semester) === Number(selectedSemester));
    if (matching.length > 0) {
      setSectionChoice('all');
      setSelected(matching.map((s) => s._id));
    }
  }, [data?.sections, selectedSemester]);

  // When semester changes: reset the previously selected section and clear previous results
  const handleSemesterChange = (newSem) => {
    setSelectedSemester(newSem);
    setSectionChoice('');
    setSelected([]);
    setResult(null);
    setRunError(null);
  };

  // When section choice changes: handle 'all', specific section ID, or unselect
  const handleSectionChange = (choice) => {
    setSectionChoice(choice);
    if (!choice) {
      setSelected([]);
    } else if (choice === 'all') {
      setSelected(semesterSections.map((s) => s._id));
    } else {
      setSelected([choice]);
    }
    setResult(null);
    setRunError(null);
  };

  const selectedSectionObj = useMemo(() => {
    if (!sectionChoice || sectionChoice === 'all') return null;
    return semesterSections.find((s) => s._id === sectionChoice) || null;
  }, [semesterSections, sectionChoice]);

  // Active sections currently selected
  const activeSections = useMemo(() => {
    if (!data?.sections || !selected.length) return [];
    return data.sections.filter((s) => selected.includes(s._id));
  }, [data?.sections, selected]);

  // Helper to determine the relevant teaching subjects for a specific section
  const getSubjectsForSection = useCallback(
    (sec) => {
      if (!data || !data.subjects || !sec) return [];
      const targetSemester = Number(sec.semester || selectedSemester);
      const secDept = (sec.department || '').trim().toUpperCase();

      if (targetSemester === 5) {
        const excludedCodes = new Set(['24NYP3', '24CS561', '24CS564', '24CS565', '24CS562', '24CS563']);
        return data.subjects.filter((sub) => {
          const code = (sub.subjectCode || '').trim();
          if (excludedCodes.has(code)) return false;
          const matchesSemester = Number(sub.semester) === 5;
          const matchesDepartment = !secDept || (sub.department || '').trim().toUpperCase() === secDept;
          return matchesSemester && matchesDepartment;
        });
      }

      if (targetSemester === 3) {
        const excludedCodes = new Set(['25SCR', '25NYP1', '25BCM301', '25CS307X']);
        return data.subjects.filter((sub) => {
          const code = (sub.subjectCode || '').trim();
          if (excludedCodes.has(code)) return false;
          return Number(sub.semester) === 3;
        });
      }

      if (targetSemester === 7) {
        const coreCodes = new Set(['23CS701', '23CS702', '23CS703']);
        const electives = sectionElectives[sec.sectionId] || DEFAULT_7TH_ELECTIVES[sec.sectionId] || {};
        const chosenElectiveCodes = new Set([electives.pe4, electives.oe2].filter(Boolean));
        return data.subjects.filter((sub) => {
          if (Number(sub.semester) !== 7) return false;
          const code = (sub.subjectCode || '').trim();
          return coreCodes.has(code) || chosenElectiveCodes.has(code);
        });
      }

      return data.subjects.filter((sub) => Number(sub.semester) === targetSemester);
    },
    [data, selectedSemester, sectionElectives]
  );

  // Pre-populate faculty assignments per section from each subject's existing faculty list.
  useEffect(() => {
    if (!data || !data.subjects || !data.sections) return;
    setSectionFacultyAssignments((prev) => {
      const next = { ...prev };
      data.sections.forEach((sec) => {
        const secKey = sec.sectionId;
        if (!next[secKey]) {
          const secMap = {};
          const secSubs = getSubjectsForSection(sec);
          secSubs.forEach((sub) => {
            const sId = String(sub._id);
            const defaultFaculty = (sub.faculty || []).map((f) =>
              typeof f === 'object' && f !== null ? String(f._id) : String(f)
            );
            secMap[sId] = defaultFaculty;
          });
          next[secKey] = secMap;
        }
      });
      return next;
    });
  }, [data, getSubjectsForSection]);

  // Combined relevant subjects across all selected sections (for overall statistics / counts)
  const relevantSubjects = useMemo(() => {
    if (!activeSections.length) return [];
    const map = new Map();
    activeSections.forEach((sec) => {
      getSubjectsForSection(sec).forEach((sub) => {
        map.set(String(sub._id), sub);
      });
    });
    return Array.from(map.values());
  }, [activeSections, getSubjectsForSection]);

  const [addingCoFacultyFor, setAddingCoFacultyFor] = useState({});

  // Sort faculties alphabetically by name for clean dropdown display
  const sortedFaculty = useMemo(() => {
    return [...(data?.faculty || [])].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [data?.faculty]);

  // Lookup map for fast access to faculty details by ID
  const facultyMap = useMemo(() => {
    const map = new Map();
    (data?.faculty || []).forEach((f) => map.set(String(f._id), f));
    return map;
  }, [data?.faculty]);

  const handleSelectFaculty = (sectionKey, subjectId, facultyId) => {
    const sId = String(subjectId);
    setSectionFacultyAssignments((prev) => {
      const secMap = prev[sectionKey] || {};
      const current = (secMap[sId] || []).map(String);
      let updated;
      if (!facultyId) {
        updated = [];
      } else if (current.length <= 1) {
        updated = [String(facultyId)];
      } else if (!current.includes(String(facultyId))) {
        updated = [String(facultyId), ...current.slice(1)];
      } else {
        updated = current;
      }
      return {
        ...prev,
        [sectionKey]: {
          ...secMap,
          [sId]: updated,
        },
      };
    });
  };

  const handleAddCoFaculty = (sectionKey, subjectId, facultyId) => {
    const sId = String(subjectId);
    if (!facultyId) return;
    setSectionFacultyAssignments((prev) => {
      const secMap = prev[sectionKey] || {};
      const current = (secMap[sId] || []).map(String);
      if (current.includes(String(facultyId))) return prev;
      return {
        ...prev,
        [sectionKey]: {
          ...secMap,
          [sId]: [...current, String(facultyId)],
        },
      };
    });
    setAddingCoFacultyFor((prev) => ({ ...prev, [`${sectionKey}_${sId}`]: false }));
  };

  const handleRemoveFaculty = (sectionKey, subjectId, facultyId) => {
    const sId = String(subjectId);
    setSectionFacultyAssignments((prev) => {
      const secMap = prev[sectionKey] || {};
      const current = (secMap[sId] || []).map(String);
      return {
        ...prev,
        [sectionKey]: {
          ...secMap,
          [sId]: current.filter((id) => id !== String(facultyId)),
        },
      };
    });
  };

  const handleAutoAssignSection = (sec) => {
    if (!sortedFaculty.length || !sec) return;
    const secKey = sec.sectionId;
    const secSubs = getSubjectsForSection(sec);
    const secIdx = Math.max(0, activeSections.findIndex((s) => s.sectionId === secKey));
    let facIndex = secIdx * 4;

    setSectionFacultyAssignments((prev) => {
      const secMap = { ...(prev[secKey] || {}) };
      secSubs.forEach((sub) => {
        const sId = String(sub._id);
        if (!secMap[sId] || secMap[sId].length === 0) {
          const fac = sortedFaculty[facIndex % sortedFaculty.length];
          secMap[sId] = [String(fac._id)];
          facIndex += 1;
        }
      });
      return {
        ...prev,
        [secKey]: secMap,
      };
    });

    if (selectedSemester === '5') {
      setS5Electives((prev) => {
        const curr = prev[secKey] || {
          group1: { studentCount: 20, facultyId: '' },
          group2: { studentCount: 20, facultyId: '' },
          group3: { studentCount: 20, facultyId: '' },
        };
        let elFacIdx = secIdx * 3 + 12;
        return {
          ...prev,
          [secKey]: {
            group1: {
              ...curr.group1,
              facultyId: curr.group1.facultyId || String(sortedFaculty[elFacIdx++ % sortedFaculty.length]._id),
            },
            group2: {
              ...curr.group2,
              facultyId: curr.group2.facultyId || String(sortedFaculty[elFacIdx++ % sortedFaculty.length]._id),
            },
            group3: {
              ...curr.group3,
              facultyId: curr.group3.facultyId || String(sortedFaculty[elFacIdx++ % sortedFaculty.length]._id),
            },
          },
        };
      });
    }

    toast.info(`Assigned faculty for ${secKey}`);
  };

  const handleAutoAssignAllSections = () => {
    if (!sortedFaculty.length) return;
    activeSections.forEach((sec) => {
      handleAutoAssignSection(sec);
    });
    toast.info('Assigned faculty across all selected sections');
  };

  const existingCount = useMemo(() => {
    if (!data) return 0;
    const chosen = new Set(selected);
    return data.entries.filter((e) => e.section && chosen.has(e.section._id)).length;
  }, [data, selected]);

  const missingFaculty = useMemo(() => {
    if (!activeSections.length) return false;
    return activeSections.some((sec) => {
      const secKey = sec.sectionId;
      const secMap = sectionFacultyAssignments[secKey] || {};
      const secSubs = getSubjectsForSection(sec);
      if (secSubs.length === 0) return false;
      return secSubs.some((sub) => {
        const sId = String(sub._id);
        const assigned = secMap[sId] || [];
        return assigned.length === 0;
      });
    });
  }, [activeSections, sectionFacultyAssignments, getSubjectsForSection]);

  const missingElectiveFaculty = useMemo(() => {
    if (selectedSemester !== '5') return false;
    const activeSections = (data?.sections || []).filter((s) => selected.includes(s._id));
    return activeSections.some((sec) => {
      const cfg = s5Electives[sec.sectionId];
      if (!cfg) return true;
      return !cfg.group1?.facultyId || !cfg.group2?.facultyId || !cfg.group3?.facultyId;
    });
  }, [selectedSemester, data?.sections, selected, s5Electives]);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    setResult(null);
    const started = performance.now();
    try {
      const body = { strategy, dryRun: previewOnly, replaceExisting: replace };
      if (selected.length > 0) body.sectionIds = selected;
      if (selectedSemester) body.semester = Number(selectedSemester);

      // Section-specific elective group mapping for 5th semester
      if (Number(selectedSemester) === 5 && data && data.sections) {
        const electiveGroupsPayload = {};
        const activeSections = data.sections.filter((s) => selected.includes(s._id));

        activeSections.forEach((sec) => {
          const secCfg = s5Electives[sec.sectionId] || {
            group1: { studentCount: 20, facultyId: '' },
            group2: { studentCount: 20, facultyId: '' },
            group3: { studentCount: 20, facultyId: '' },
          };

          const sId = String(sec._id);
          const groups = [
            {
              group: 'Group 1',
              subjectCode: '24CS562',
              facultyId: secCfg.group1?.facultyId || undefined,
              studentCount: secCfg.group1?.studentCount ? Number(secCfg.group1.studentCount) : undefined,
            },
            {
              group: 'Group 2',
              subjectCode: '24CS562',
              facultyId: secCfg.group2?.facultyId || undefined,
              studentCount: secCfg.group2?.studentCount ? Number(secCfg.group2.studentCount) : undefined,
            },
            {
              group: 'Group 3',
              subjectCode: '24CS563',
              facultyId: secCfg.group3?.facultyId || undefined,
              studentCount: secCfg.group3?.studentCount ? Number(secCfg.group3.studentCount) : undefined,
            },
          ];

          electiveGroupsPayload[sId] = groups;
          electiveGroupsPayload[sec.sectionId] = groups;
        });

        body.electiveGroups = electiveGroupsPayload;
      }

      // Section-specific elective mapping for 7th semester
      if (Number(selectedSemester) === 7 && data && data.sections && data.subjects) {
        const sectionSubjectIds = {};
        const activeSections = data.sections.filter((s) => selected.includes(s._id));

        const coreSubjects = data.subjects.filter(
          (sub) => Number(sub.semester) === 7 && ['23CS701', '23CS702', '23CS703'].includes(sub.subjectCode)
        );
        const coreIds = coreSubjects.map((s) => String(s._id));

        activeSections.forEach((sec) => {
          const electives = sectionElectives[sec.sectionId] || DEFAULT_7TH_ELECTIVES[sec.sectionId] || {};
          const electiveCodes = [electives.pe4, electives.oe2].filter(Boolean);
          const electiveSubs = data.subjects.filter(
            (sub) => Number(sub.semester) === 7 && electiveCodes.includes(sub.subjectCode)
          );
          const chosenIds = [...coreIds, ...electiveSubs.map((s) => String(s._id))];

          sectionSubjectIds[String(sec._id)] = chosenIds;
          sectionSubjectIds[sec.sectionId] = chosenIds;
        });

        body.sectionSubjectIds = sectionSubjectIds;
      }

      // Include section-wise faculty assignments
      const sectionFacultyPayload = {};
      activeSections.forEach((sec) => {
        const secKey = sec.sectionId;
        const sId = String(sec._id);
        const secMap = sectionFacultyAssignments[secKey] || {};
        const secPayload = {};
        const secSubjects = getSubjectsForSection(sec);
        secSubjects.forEach((sub) => {
          const subId = String(sub._id);
          const assigned = (secMap[subId] || []).map(String);
          if (assigned.length > 0) {
            secPayload[subId] = assigned;
          }
        });
        if (Object.keys(secPayload).length > 0) {
          sectionFacultyPayload[sId] = secPayload;
          sectionFacultyPayload[secKey] = secPayload;
        }
      });

      if (Object.keys(sectionFacultyPayload).length > 0) {
        body.facultyAssignments = sectionFacultyPayload;
      }

      const response = await generateTimetable(body);
      setResult({ data: response, ms: performance.now() - started, saved: !previewOnly });
      if (previewOnly) toast.info('Preview ready - nothing was saved');
      else if (response.stats.periodsCreated > 0) toast.success(`Timetable saved: ${response.stats.periodsCreated} periods`);
      else toast.error('No periods could be scheduled');
      if (!previewOnly) reload();
    } catch (err) {
      setRunError(err);
    } finally {
      setRunning(false);
    }
  };

  const handleSavePreview = async () => {
    if (!result?.data?.entries?.length) return;
    setSavingPreview(true);
    try {
      await saveTimetable(result.data.entries, true);
      toast.success(`Timetable saved: ${result.data.entries.length} periods written to MongoDB`);
      setResult((prev) => ({ ...prev, saved: true }));
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPreview(false);
    }
  };

  const noSections = data && data.sections.length === 0;
  const noSlots = data && data.timeSlots.filter((s) => (s.slotType || 'teaching') === 'teaching').length === 0;
  const canRun =
    Boolean(data) &&
    !noSections &&
    !noSlots &&
    Boolean(selectedSemester) &&
    selected.length > 0 &&
    relevantSubjects.length > 0 &&
    !missingFaculty &&
    !missingElectiveFaculty &&
    !running;

  return (
    <>
      <PageHeader
        title="Generate Timetable"
        subtitle="Choose sections, eligible faculty, and an algorithm. Use Preview first: it shows the result without saving anything."
      />
      {loading && <LoadingBlock label="Loading data..." />}
      {error && <ErrorAlert error={error} title="Could not load data" onRetry={reload} />}

      {data && (
        <div className="stack">
          <div className="grid cols-2">
            <Card
              title="1. Semester & Section Selection"
              subtitle="Select the academic semester and section to schedule."
            >
              {noSections ? (
                <EmptyState icon={CalendarPlus} title="No sections yet">
                  Create sections under <Link to="/manage">Manage Data</Link>.
                </EmptyState>
              ) : (
                <div className="stack" style={{ gap: 14 }}>
                  {/* Select Semester Dropdown */}
                  <div className="field" style={{ margin: 0 }}>
                    <label
                      htmlFor="select-semester"
                      style={{
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        display: 'block',
                        marginBottom: 6,
                        color: 'var(--text)',
                      }}
                    >
                      Select Semester
                    </label>
                    <select
                      id="select-semester"
                      className="select"
                      value={selectedSemester}
                      disabled={running}
                      onChange={(e) => handleSemesterChange(e.target.value)}
                      style={{
                        width: '100%',
                        maxWidth: 420,
                        background: '#ffffff',
                      }}
                    >
                      <option value="">-- Select Semester --</option>
                      <option value="3">3rd Semester (CSE)</option>
                      <option value="5">5th Semester (CSE)</option>
                      <option value="7">7th Semester (CSE)</option>
                    </select>
                  </div>

                  {/* Display Selected Semester */}
                  {selectedSemester && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 12px',
                        borderRadius: 'var(--radius-sm, 6px)',
                        background: 'var(--accent-soft, #e8f0fe)',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        color: 'var(--text)',
                        fontSize: '0.875rem',
                        width: 'fit-content',
                      }}
                    >
                      <GraduationCap size={15} style={{ color: 'var(--accent, #3b82f6)' }} />
                      <span style={{ fontSize: '0.8125rem', color: 'var(--muted)', fontWeight: 500 }}>
                        Selected Semester:
                      </span>
                      <strong style={{ fontWeight: 600 }}>
                        {selectedSemester === '3'
                          ? '3rd Semester'
                          : selectedSemester === '5'
                          ? '5th Semester'
                          : '7th Semester'}{' '}
                        (CSE)
                      </strong>
                    </div>
                  )}

                  {/* Select Section Dropdown */}
                  <div className="field" style={{ margin: 0 }}>
                    <label
                      htmlFor="select-section"
                      style={{
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        display: 'block',
                        marginBottom: 6,
                        color: 'var(--text)',
                      }}
                    >
                      Select Section
                    </label>
                    <select
                      id="select-section"
                      className="select"
                      value={sectionChoice}
                      disabled={running || !selectedSemester || semesterSections.length === 0}
                      onChange={(e) => handleSectionChange(e.target.value)}
                      style={{
                        width: '100%',
                        maxWidth: 420,
                        background: '#ffffff',
                      }}
                    >
                      {!selectedSemester ? (
                        <option value="">-- Select a semester first --</option>
                      ) : semesterSections.length === 0 ? (
                        <option value="">-- No sections found for Semester {selectedSemester} --</option>
                      ) : (
                        <>
                          <option value="">-- Select Section --</option>
                          {semesterSections.length > 1 && (
                            <option value="all">All Sections ({semesterSections.length} sections)</option>
                          )}
                          {semesterSections.map((s) => (
                            <option key={s._id} value={s._id}>
                              {s.sectionId} ({s.studentCount} students)
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </div>

                  {/* Display Selected Section(s) */}
                  {selected.length > 0 && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 12px',
                        borderRadius: 'var(--radius-sm, 6px)',
                        background: 'var(--accent-soft, #e8f0fe)',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        color: 'var(--text)',
                        fontSize: '0.875rem',
                        width: 'fit-content',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Users size={15} style={{ color: 'var(--accent, #3b82f6)' }} />
                      <span style={{ fontSize: '0.8125rem', color: 'var(--muted)', fontWeight: 500 }}>
                        Selected Section:
                      </span>
                      <strong style={{ fontWeight: 600 }}>
                        {sectionChoice === 'all'
                          ? `All Sections (${semesterSections.map((s) => s.sectionId).join(', ')})`
                          : selectedSectionObj?.sectionId}
                      </strong>
                      {sectionChoice !== 'all' && selectedSectionObj && (
                        <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                          ({selectedSectionObj.studentCount} students)
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSectionChange('')}
                        disabled={running}
                        title="Clear section selection"
                        aria-label="Clear section selection"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          cursor: running ? 'not-allowed' : 'pointer',
                          color: 'var(--muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: 2,
                          marginLeft: 4,
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {selectedSemester && semesterSections.length === 0 && (
                    <div style={{ color: 'var(--warning, #b45309)', fontSize: '0.8125rem' }}>
                      ℹ No sections found in database for Semester {selectedSemester}. You can add them under Manage Data.
                    </div>
                  )}

                  {selectedSemester && semesterSections.length > 0 && selected.length === 0 && (
                    <div style={{ color: 'var(--danger, #dc2626)', fontSize: '0.8125rem' }}>
                      ⚠ Please select a section (or all sections) from the dropdown above.
                    </div>
                  )}

                  {existingCount > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <Alert type="warning">
                        {existingCount} period{existingCount === 1 ? '' : 's'} already exist for the selected section{selected.length > 1 ? 's' : ''}.
                        Generation will overwrite them when saved.
                      </Alert>
                    </div>
                  )}
                </div>
              )}
            </Card>

            <Card title="2. Algorithm">
              <div className="choice-grid">
                {STRATEGIES.map(({ value, title, icon: Icon, desc }) => (
                  <button key={value} type="button" className={`choice ${strategy === value ? 'selected' : ''}`} onClick={() => setStrategy(value)} disabled={running}>
                    <div className="choice-title"><Icon size={17} />{title}</div>
                    <div className="choice-desc">{desc}</div>
                  </button>
                ))}
              </div>

              <h4 className="card-title" style={{ margin: '20px 0 10px' }}>Options</h4>
              <div className="stack" style={{ gap: 12 }}>
                <label className="toggle">
                  <input type="checkbox" checked={previewOnly} onChange={(e) => setPreviewOnly(e.target.checked)} disabled={running} />
                  <span><strong>Preview only</strong><div className="field-hint">Run the algorithm but do not save. Recommended before saving.</div></span>
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={running} />
                  <span><strong>Replace existing timetable</strong><div className="field-hint">Deletes the existing periods of the selected sections when saving.</div></span>
                </label>
              </div>
            </Card>
          </div>

          {/* 5th Semester Independent Elective Groups */}
          {selectedSemester === '5' && (
            <Card
              title="3. Semester-5 Elective Group Management"
              subtitle="Configure student group sizes and independent faculty assignments for Group 1, Group 2, and Group 3 across Semester-5 sections."
            >
              <div className="stack" style={{ gap: 16 }}>
                <Alert type="warning" title="Official Enrolment Counts Required">
                  Official enrolment counts are required before final timetable generation. Group sizes are independently configurable below. All 3 elective groups in each section will be scheduled simultaneously in separate theory classrooms.
                </Alert>

                {semesterSections.map((sec) => {
                  const isTargeted = selected.includes(sec._id);
                  const cfg = s5Electives[sec.sectionId] || {
                    group1: { studentCount: 20, facultyId: '' },
                    group2: { studentCount: 20, facultyId: '' },
                    group3: { studentCount: 20, facultyId: '' },
                  };

                  const totalEnrolled =
                    (Number(cfg.group1?.studentCount) || 0) +
                    (Number(cfg.group2?.studentCount) || 0) +
                    (Number(cfg.group3?.studentCount) || 0);

                  return (
                    <div
                      key={sec._id}
                      style={{
                        padding: '16px 20px',
                        borderRadius: 'var(--radius-sm, 8px)',
                        border: isTargeted ? '2px solid var(--accent, #3b82f6)' : '1px solid var(--border)',
                        background: isTargeted ? 'rgba(59, 130, 246, 0.02)' : 'var(--card)',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          marginBottom: 12,
                          paddingBottom: 8,
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <BookOpen size={18} style={{ color: 'var(--accent, #3b82f6)' }} />
                          <strong style={{ fontSize: '1.05rem', color: 'var(--text)' }}>
                            Section {sec.sectionId}
                          </strong>
                          <Badge tone="info">{sec.studentCount} students total</Badge>
                          <Badge tone={totalEnrolled === sec.studentCount ? 'success' : 'neutral'}>
                            Enrolled: {totalEnrolled} / {sec.studentCount}
                          </Badge>
                          {isTargeted && <Badge tone="success">Active in this generation</Badge>}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                          Simultaneous Scheduling: 3 Groups · 3 Separate Classrooms · 3 p/wk
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                          gap: 16,
                        }}
                      >
                        {/* Group 1: 24CS562 */}
                        <div
                          style={{
                            padding: '12px 14px',
                            borderRadius: 'var(--radius-sm, 6px)',
                            border: '1px solid var(--border)',
                            background: 'var(--card)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                            <Badge tone="primary">Group 1</Badge>
                            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>3 p/wk · Theory</span>
                          </div>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 2 }}>
                            24CS562
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 10 }}>
                            Data Mining and Warehousing
                          </div>

                          <div className="field" style={{ margin: '0 0 10px' }}>
                            <label
                              htmlFor={`s5-g1-count-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Enrolled Students
                            </label>
                            <input
                              id={`s5-g1-count-${sec._id}`}
                              type="number"
                              className="input"
                              min="1"
                              max={sec.studentCount}
                              value={cfg.group1?.studentCount ?? 20}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group1', 'studentCount', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            />
                          </div>

                          <div className="field" style={{ margin: 0 }}>
                            <label
                              htmlFor={`s5-g1-fac-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Assigned Faculty
                            </label>
                            <select
                              id={`s5-g1-fac-${sec._id}`}
                              className="select"
                              value={cfg.group1?.facultyId || ''}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group1', 'facultyId', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            >
                              <option value="">-- Select Faculty --</option>
                              {sortedFaculty.map((f) => (
                                <option key={f._id} value={f._id}>
                                  {f.name} ({f.facultyId})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Group 2: 24CS562 */}
                        <div
                          style={{
                            padding: '12px 14px',
                            borderRadius: 'var(--radius-sm, 6px)',
                            border: '1px solid var(--border)',
                            background: 'var(--card)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                            <Badge tone="primary">Group 2</Badge>
                            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>3 p/wk · Theory</span>
                          </div>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 2 }}>
                            24CS562
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 10 }}>
                            Data Mining and Warehousing
                          </div>

                          <div className="field" style={{ margin: '0 0 10px' }}>
                            <label
                              htmlFor={`s5-g2-count-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Enrolled Students
                            </label>
                            <input
                              id={`s5-g2-count-${sec._id}`}
                              type="number"
                              className="input"
                              min="1"
                              max={sec.studentCount}
                              value={cfg.group2?.studentCount ?? 20}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group2', 'studentCount', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            />
                          </div>

                          <div className="field" style={{ margin: 0 }}>
                            <label
                              htmlFor={`s5-g2-fac-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Assigned Faculty
                            </label>
                            <select
                              id={`s5-g2-fac-${sec._id}`}
                              className="select"
                              value={cfg.group2?.facultyId || ''}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group2', 'facultyId', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            >
                              <option value="">-- Select Faculty --</option>
                              {sortedFaculty.map((f) => (
                                <option key={f._id} value={f._id}>
                                  {f.name} ({f.facultyId})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Group 3: 24CS563 */}
                        <div
                          style={{
                            padding: '12px 14px',
                            borderRadius: 'var(--radius-sm, 6px)',
                            border: '1px solid var(--border)',
                            background: 'var(--card)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                            <Badge tone="purple">Group 3</Badge>
                            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>3 p/wk · Theory</span>
                          </div>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 2 }}>
                            24CS563
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 10 }}>
                            Internet of Things
                          </div>

                          <div className="field" style={{ margin: '0 0 10px' }}>
                            <label
                              htmlFor={`s5-g3-count-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Enrolled Students
                            </label>
                            <input
                              id={`s5-g3-count-${sec._id}`}
                              type="number"
                              className="input"
                              min="1"
                              max={sec.studentCount}
                              value={cfg.group3?.studentCount ?? 20}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group3', 'studentCount', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            />
                          </div>

                          <div className="field" style={{ margin: 0 }}>
                            <label
                              htmlFor={`s5-g3-fac-${sec._id}`}
                              style={{ fontWeight: 600, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}
                            >
                              Assigned Faculty
                            </label>
                            <select
                              id={`s5-g3-fac-${sec._id}`}
                              className="select"
                              value={cfg.group3?.facultyId || ''}
                              disabled={running}
                              onChange={(e) => handleS5ElectiveChange(sec.sectionId, 'group3', 'facultyId', e.target.value)}
                              style={{ width: '100%', background: '#ffffff' }}
                            >
                              <option value="">-- Select Faculty --</option>
                              {sortedFaculty.map((f) => (
                                <option key={f._id} value={f._id}>
                                  {f.name} ({f.facultyId})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* 7th Semester Independent Elective Selection */}
          {selectedSemester === '7' && (
            <Card
              title="3. Elective Selection (7th Semester)"
              subtitle="Configure independent electives for each 7th-semester section. Changing electives for one section does not affect any other section."
            >
              <div className="stack" style={{ gap: 16 }}>
                {semesterSections.map((sec) => {
                  const isTargeted = selected.includes(sec._id);
                  const electives = sectionElectives[sec.sectionId] || DEFAULT_7TH_ELECTIVES[sec.sectionId] || {};

                  return (
                    <div
                      key={sec._id}
                      style={{
                        padding: '16px 20px',
                        borderRadius: 'var(--radius-sm, 8px)',
                        border: isTargeted ? '2px solid var(--accent, #3b82f6)' : '1px solid var(--border)',
                        background: isTargeted ? 'rgba(59, 130, 246, 0.02)' : 'var(--card)',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          marginBottom: 12,
                          paddingBottom: 8,
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <BookOpen size={18} style={{ color: 'var(--accent, #3b82f6)' }} />
                          <strong style={{ fontSize: '1.05rem', color: 'var(--text)' }}>
                            Section {sec.sectionId}
                          </strong>
                          <Badge tone="info">{sec.studentCount} students</Badge>
                          {isTargeted && <Badge tone="success">Active in this generation</Badge>}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                          3 Core Subjects (10 p/wk) + 3 Electives (9 p/wk)
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                          gap: 16,
                        }}
                      >
                        {/* Professional Elective III */}
                        <div className="field" style={{ margin: 0 }}>
                          <label
                            htmlFor={`pe3-${sec._id}`}
                            style={{
                              fontWeight: 600,
                              fontSize: '0.825rem',
                              display: 'block',
                              marginBottom: 5,
                              color: 'var(--text)',
                            }}
                          >
                            Professional Elective III (PE-III)
                          </label>
                          <select
                            id={`pe3-${sec._id}`}
                            className="select"
                            value={electives.pe3 || ''}
                            disabled={running}
                            onChange={(e) => handleElectiveChange(sec.sectionId, 'pe3', e.target.value)}
                            style={{ width: '100%', background: '#ffffff' }}
                          >
                            {PE3_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt} (3 p/wk · Theory)
                              </option>
                            ))}
                          </select>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 4 }}>
                            ℹ 6 options available · Official MCE subject code pending
                          </div>
                        </div>

                        {/* Professional Elective IV */}
                        <div className="field" style={{ margin: 0 }}>
                          <label
                            htmlFor={`pe4-${sec._id}`}
                            style={{
                              fontWeight: 600,
                              fontSize: '0.825rem',
                              display: 'block',
                              marginBottom: 5,
                              color: 'var(--text)',
                            }}
                          >
                            Professional Elective IV (PE-IV)
                          </label>
                          <select
                            id={`pe4-${sec._id}`}
                            className="select"
                            value={electives.pe4 || ''}
                            disabled={running}
                            onChange={(e) => handleElectiveChange(sec.sectionId, 'pe4', e.target.value)}
                            style={{ width: '100%', background: '#ffffff' }}
                          >
                            {PE4_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.code} — {opt.name} (3 p/wk · Theory)
                              </option>
                            ))}
                          </select>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 4 }}>
                            Theory subject · Regular classroom
                          </div>
                        </div>

                        {/* Open Elective II */}
                        <div className="field" style={{ margin: 0 }}>
                          <label
                            htmlFor={`oe2-${sec._id}`}
                            style={{
                              fontWeight: 600,
                              fontSize: '0.825rem',
                              display: 'block',
                              marginBottom: 5,
                              color: 'var(--text)',
                            }}
                          >
                            Open Elective II (OE-II)
                          </label>
                          <select
                            id={`oe2-${sec._id}`}
                            className="select"
                            value={electives.oe2 || ''}
                            disabled={running}
                            onChange={(e) => handleElectiveChange(sec.sectionId, 'oe2', e.target.value)}
                            style={{ width: '100%', background: '#ffffff' }}
                          >
                            {OE2_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.code} — {opt.name} (3 p/wk · Theory)
                              </option>
                            ))}
                          </select>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 4 }}>
                            Open elective for 7th semester
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Section-Wise Faculty Selection Cards */}
          {activeSections.length === 0 ? (
            <Card
              title={`${selectedSemester === '7' || selectedSemester === '5' ? '4' : '3'}. Faculty Selection`}
              subtitle="Select a section or all sections above to configure faculty assignments."
            >
              <p className="muted">Please select a section or all sections above.</p>
            </Card>
          ) : (
            <div className="stack" style={{ gap: 16 }}>
              {activeSections.length > 1 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    padding: '12px 18px',
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm, 8px)',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--text)' }}>
                      {selectedSemester === '7' || selectedSemester === '5' ? '4' : '3'}. Section-Wise Faculty Assignments ({activeSections.length} sections)
                    </h3>
                    <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                      Each section is configured independently. Use per-section cards below, or auto-assign all sections simultaneously.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={Sparkles}
                    onClick={handleAutoAssignAllSections}
                    disabled={running}
                    title="Quickly assign available faculty across all selected sections with rotated allocation"
                  >
                    Quick Auto-Assign All Sections
                  </Button>
                </div>
              )}

              {activeSections.map((sec) => {
                const secKey = sec.sectionId;
                const secSubs = getSubjectsForSection(sec);
                const secFacultyMap = sectionFacultyAssignments[secKey] || {};

                return (
                  <Card
                    key={sec._id}
                    title={
                      activeSections.length === 1
                        ? `${selectedSemester === '7' || selectedSemester === '5' ? '4' : '3'}. Faculty Selection — ${sec.sectionId}`
                        : `${sec.sectionId} — Faculty Selection`
                    }
                    subtitle={`Configure independent faculty for ${sec.sectionId} (${sec.studentCount} students · ${secSubs.length} subjects)`}
                    actions={
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        icon={Sparkles}
                        onClick={() => handleAutoAssignSection(sec)}
                        disabled={running || secSubs.length === 0}
                        title={`Quickly assign available faculty for ${sec.sectionId}`}
                      >
                        Quick Auto-Assign ({sec.sectionId})
                      </Button>
                    }
                  >
                    {secSubs.length === 0 ? (
                      <p className="muted">No subjects found for {sec.sectionId}.</p>
                    ) : (
                      <div className="stack" style={{ gap: 14 }}>
                        {secSubs.map((sub) => {
                          const sId = String(sub._id);
                          const assigned = (secFacultyMap[sId] || []).map(String);
                          const hasNone = assigned.length === 0;
                          const selectedFacultyObjects = assigned
                            .map((id) => facultyMap.get(id))
                            .filter(Boolean);
                          const isAddingCo = !!addingCoFacultyFor[`${secKey}_${sId}`];

                          return (
                            <div
                              key={sub._id}
                              style={{
                                padding: '14px 18px',
                                borderRadius: 'var(--radius-sm, 8px)',
                                border: `1px solid ${hasNone ? 'rgba(220, 38, 38, 0.3)' : 'var(--border)'}`,
                                background: hasNone ? '#fff9f9' : 'var(--card)',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                  gap: 8,
                                  marginBottom: 12,
                                }}
                              >
                                <div>
                                  <strong style={{ fontSize: '1rem', marginRight: 8, color: 'var(--text)' }}>
                                    {sub.subjectCode}
                                  </strong>
                                  <span style={{ fontWeight: 500, color: 'var(--text)' }}>{sub.subjectName}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                  <Badge tone="info">Sem {sub.semester}</Badge>
                                  <Badge tone={sub.requiresLab ? 'purple' : 'blue'}>
                                    {sub.subjectType || (sub.requiresLab ? 'lab' : 'theory')}
                                  </Badge>
                                  <Badge tone="neutral">{sub.periodsPerWeek} periods/wk</Badge>
                                </div>
                              </div>

                              {/* Dropdown Selection Component */}
                              <div className="field" style={{ margin: '8px 0 0' }}>
                                <label
                                  htmlFor={`select-faculty-${secKey}-${sId}`}
                                  style={{
                                    fontWeight: 600,
                                    fontSize: '0.85rem',
                                    display: 'block',
                                    marginBottom: 6,
                                    color: 'var(--text)',
                                  }}
                                >
                                  Select Faculty for {secKey}
                                </label>
                                <div
                                  style={{
                                    display: 'flex',
                                    gap: 10,
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <select
                                    id={`select-faculty-${secKey}-${sId}`}
                                    className="select"
                                    value={assigned[0] || ''}
                                    disabled={running}
                                    onChange={(e) => handleSelectFaculty(secKey, sId, e.target.value)}
                                    style={{
                                      flex: '1 1 280px',
                                      maxWidth: 420,
                                      background: '#ffffff',
                                    }}
                                  >
                                    <option value="">-- Select Faculty --</option>
                                    {sortedFaculty.map((f) => (
                                      <option key={f._id} value={f._id}>
                                        {f.name} ({f.facultyId}{f.designation ? ` — ${f.designation}` : ''})
                                      </option>
                                    ))}
                                  </select>

                                  {selectedFacultyObjects.length === 1 && !isAddingCo && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      icon={Plus}
                                      onClick={() => setAddingCoFacultyFor((prev) => ({ ...prev, [`${secKey}_${sId}`]: true }))}
                                      disabled={running}
                                    >
                                      Add Co-Faculty
                                    </Button>
                                  )}
                                </div>
                              </div>

                              {/* Optional Co-Faculty Dropdown */}
                              {isAddingCo && (
                                <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
                                  <label
                                    htmlFor={`select-co-faculty-${secKey}-${sId}`}
                                    style={{
                                      fontWeight: 600,
                                      fontSize: '0.85rem',
                                      display: 'block',
                                      marginBottom: 6,
                                      color: 'var(--muted)',
                                    }}
                                  >
                                    Select Co-Faculty for {secKey}
                                  </label>
                                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <select
                                      id={`select-co-faculty-${secKey}-${sId}`}
                                      className="select"
                                      defaultValue=""
                                      disabled={running}
                                      onChange={(e) => handleAddCoFaculty(secKey, sId, e.target.value)}
                                      style={{ flex: '1 1 280px', maxWidth: 420, background: '#ffffff' }}
                                    >
                                      <option value="">-- Select Co-Faculty Member --</option>
                                      {sortedFaculty
                                        .filter((f) => !assigned.includes(String(f._id)))
                                        .map((f) => (
                                          <option key={f._id} value={f._id}>
                                            {f.name} ({f.facultyId}{f.designation ? ` — ${f.designation}` : ''})
                                          </option>
                                        ))}
                                    </select>
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => setAddingCoFacultyFor((prev) => ({ ...prev, [`${secKey}_${sId}`]: false }))}
                                      disabled={running}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                </div>
                              )}

                              {/* Display Selected Faculty Name(s) */}
                              {selectedFacultyObjects.length > 0 ? (
                                <div style={{ marginTop: 10 }}>
                                  <div
                                    style={{
                                      fontSize: '0.8125rem',
                                      fontWeight: 600,
                                      color: 'var(--muted)',
                                      marginBottom: 6,
                                    }}
                                  >
                                    Selected Faculty ({selectedFacultyObjects.length}):
                                  </div>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {selectedFacultyObjects.map((f) => (
                                      <div
                                        key={f._id}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          padding: '6px 12px',
                                          borderRadius: 'var(--radius-sm, 6px)',
                                          background: 'var(--accent-soft, #e8f0fe)',
                                          border: '1px solid rgba(59, 130, 246, 0.35)',
                                          color: 'var(--text)',
                                          fontSize: '0.875rem',
                                        }}
                                      >
                                        <UserCheck size={15} style={{ color: 'var(--accent, #3b82f6)' }} />
                                        <strong style={{ fontWeight: 600 }}>{f.name}</strong>
                                        <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                                          ({f.facultyId}{f.designation ? ` · ${f.designation}` : ''})
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveFaculty(secKey, sId, f._id)}
                                          disabled={running}
                                          title={`Remove ${f.name}`}
                                          aria-label={`Remove ${f.name}`}
                                          style={{
                                            background: 'transparent',
                                            border: 'none',
                                            cursor: running ? 'not-allowed' : 'pointer',
                                            color: 'var(--muted)',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            padding: 2,
                                            marginLeft: 2,
                                          }}
                                        >
                                          <X size={14} />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <div style={{ marginTop: 8, color: 'var(--danger, #dc2626)', fontSize: '0.8125rem' }}>
                                  ⚠ Please select a faculty member from the dropdown above for {secKey}.
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          <Card title="Days and time slots" subtitle="Read-only: the backend always uses every teaching slot you have defined.">
            <TimeSlotSummary timeSlots={data.timeSlots} />
          </Card>

          {noSlots && (
            <Alert type="warning" title="No teaching time slots">
              Generation needs time slots. Add them under <Link to="/manage">Manage Data - Time slots</Link>.
            </Alert>
          )}

          {missingFaculty && (
            <Alert type="warning" title="Faculty selection needed">
              Please ensure at least one faculty member is selected for each subject across all selected sections before generating (or click Quick Auto-Assign).
            </Alert>
          )}

          {missingElectiveFaculty && (
            <Alert type="warning" title="Elective faculty selection needed">
              Please select assigned faculty for Group 1, Group 2, and Group 3 across all selected Semester-5 sections (or click Quick Auto-Assign).
            </Alert>
          )}

          <div className="btn-row">
            <Button icon={Play} loading={running} disabled={!canRun} onClick={run}>
              {previewOnly ? 'Preview timetable' : 'Generate and save'}
            </Button>
            {running && (
              <span className="muted">
                {strategy === 'genetic' ? 'Running the genetic algorithm - this can take up to about 10 seconds...' : 'Generating...'}
              </span>
            )}
          </div>

          {runError && (
            <ErrorAlert error={runError} title="Generation failed" />
          )}
          {runError && runError.status === 409 && (
            <Alert type="info">Tick "Replace existing timetable" to overwrite the existing periods, or use Preview only.</Alert>
          )}

          {result && (
            <ResultPanel
              result={result}
              onSave={handleSavePreview}
              saving={savingPreview}
            />
          )}
        </div>
      )}
    </>
  );
}

function TimeSlotSummary({ timeSlots }) {
  const teaching = timeSlots.filter((s) => (s.slotType || 'teaching') === 'teaching');
  if (teaching.length === 0) return <p className="muted">No teaching slots defined.</p>;
  const days = DAY_ORDER.filter((d) => teaching.some((s) => s.dayOfWeek === d));
  return (
    <div className="btn-row" style={{ gap: 8 }}>
      {days.map((day) => {
        const list = teaching.filter((s) => s.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime));
        return (
          <Badge key={day} tone="info">
            <Clock size={12} /> {shortDay(day)}: {list.length} periods ({list[0].startTime}-{list[list.length - 1].endTime})
          </Badge>
        );
      })}
      <Link to="/manage" className="muted">Edit time slots</Link>
    </div>
  );
}

function ResultPanel({ result, onSave, saving }) {
  const { data, ms, saved } = result;
  const { stats } = data;
  const [sectionFilter, setSectionFilter] = useState('all');
  const preview = data.preview || [];
  const sectionIds = [...new Set(preview.map((p) => p.sectionId))].sort();
  const rows = preview
    .filter((p) => sectionFilter === 'all' || p.sectionId === sectionFilter)
    .sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime));

  return (
    <div className="stack">
      {saved ? (
        stats.periodsCreated > 0 ? (
          <Alert type="success" title="Timetable saved to database">
            <p>
              <strong>{stats.periodsCreated} periods</strong> were successfully saved to MongoDB and are ready to view.
            </p>
            <div style={{ marginTop: 10 }}>
              <Link to="/timetable" className="btn btn-primary btn-sm">
                View Timetable in Grid ({stats.periodsCreated} periods)
              </Link>
            </div>
          </Alert>
        ) : (
          <Alert type="warning" title="Nothing was saved">No period could be scheduled - see the reasons below.</Alert>
        )
      ) : (
        <Alert type="info" title="Preview mode: Nothing saved to database yet">
          <p>
            This timetable is currently in <strong>Preview mode</strong>. The {stats.periodsCreated} periods below have NOT been written to MongoDB yet.
          </p>
          {data.entries?.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
              <Button
                variant="primary"
                size="sm"
                icon={Save}
                loading={saving}
                onClick={onSave}
              >
                Save this timetable to database ({data.entries.length} periods)
              </Button>
              <span className="muted" style={{ fontSize: '0.85rem' }}>
                Click to write all {data.entries.length} periods directly to MongoDB.
              </span>
            </div>
          )}
        </Alert>
      )}

      <div className="grid cols-4">
        <StatCard tone="green" label="Sessions scheduled" value={`${stats.sessionsScheduled} / ${stats.sessionsRequested}`} hint={`${stats.periodsCreated} periods`} />
        <StatCard tone={stats.sessionsUnscheduled ? 'amber' : 'blue'} label="Unscheduled sessions" value={stats.sessionsUnscheduled} />
        <StatCard tone={data.validation.isValid ? 'blue' : 'amber'} label="Rule violations" value={data.validation.violations.length} hint={data.validation.isValid ? 'All hard constraints satisfied' : 'See below'} />
        <StatCard tone="purple" label="Time taken" value={formatMs(ms)} hint="Browser request time" />
      </div>

      <Alert type="info" title="Not claimed as optimized">
        {data.note} The numbers below measure this result only; use Algorithm Comparison to compare algorithms.
      </Alert>

      {!data.validation.isValid && (
        <ErrorAlert error={{ message: 'The generated timetable breaks hard constraints.', details: data.validation.violations }} title="Violations found" />
      )}

      {data.unscheduled.length > 0 && (
        <Card title="Unscheduled sessions" subtitle="These sessions could not be placed. Reasons come from the backend.">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Section</th><th>Subject</th><th className="num">Periods</th><th>Reason</th></tr></thead>
              <tbody>
                {data.unscheduled.map((u, i) => (
                  <tr key={i}>
                    <td><strong>{u.sectionId}</strong></td>
                    <td>{u.subjectCode}</td>
                    <td className="num">{u.periodsInSession}</td>
                    <td>{u.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Quality measures of this result" subtitle="Lower is better for all except 'periods scheduled'">
        <dl className="kv">
          <dt>Idle periods between classes</dt><dd>{formatNumber(data.objectiveMetrics.idlePeriodsBetweenClasses)}</dd>
          <dt>Same 1-period subject twice on a day</dt><dd>{formatNumber(data.objectiveMetrics.sameSubjectRepeatedOnDay)}</dd>
          <dt>Average unused seats</dt><dd>{formatNumber(data.objectiveMetrics.averageUnusedSeatPercent)}%</dd>
          <dt>Strategy used</dt><dd>{data.strategy}</dd>
        </dl>
      </Card>

      {preview.length > 0 && (
        <Card
          title="Preview of generated periods"
          subtitle={`${rows.length} period${rows.length === 1 ? '' : 's'} shown`}
          actions={
            <select className="select" style={{ width: 'auto' }} value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} aria-label="Filter by section">
              <option value="all">All sections</option>
              {sectionIds.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          }
        >
          <div className="table-wrap" style={{ maxHeight: 420, overflow: 'auto' }}>
            <table className="table">
              <thead><tr><th>Section</th><th>Subject</th><th>Group</th><th>Faculty</th><th>Room</th><th>Day</th><th>Time</th></tr></thead>
              <tbody>
                {rows.map((p, i) => (
                  <tr key={i}>
                    <td><strong>{p.sectionId}</strong></td>
                    <td>{p.subjectCode}</td>
                    <td>{p.electiveGroup ? <Badge tone="primary">{p.electiveGroup}</Badge> : '—'}</td>
                    <td>{p.facultyId}</td>
                    <td>{p.roomId}</td>
                    <td>{p.dayOfWeek}</td>
                    <td className="nowrap mono">{p.startTime} - {p.endTime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
