// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeliverablesView } from '../components/DeliverablesView';
import { IntakeScreen } from '../components/IntakeScreen';
import { PointsView } from '../components/PointsView';
import { ProjectBriefPanel } from '../components/ProjectBriefPanel';
import { QuestionsView } from '../components/QuestionsView';
import { SavedBriefsDrawer } from '../components/SavedBriefsDrawer';
import { BAKERY_SAMPLE_TEXT, STUDIO_SAMPLE_TEXT, createBakerySampleAnalysis } from '../data/samples';
import type { ProjectBrief, SavedBriefSummary } from '../types/brief';

describe('BriefReady UI components', () => {
  afterEach(() => {
    cleanup();
  });

  it('IntakeScreen handles sample buttons, validation, error retry, and saved briefs', () => {
    const onChangeText = vi.fn();
    const onAnalyse = vi.fn();
    const onOpenInstantDemo = vi.fn();
    const onLoadSavedBrief = vi.fn();
    const sample = createBakerySampleAnalysis();
    const saved: SavedBriefSummary[] = [
      {
        id: 'brief_1',
        title: 'Bakery Site',
        readinessScore: 85,
        updatedAtLabel: 'Dec 12, 10:00 AM',
        hasEdits: true,
        analysis: sample,
      },
    ];

    const { rerender } = render(
      <IntakeScreen
        requestText=""
        onChangeText={onChangeText}
        onAnalyse={onAnalyse}
        onOpenInstantDemo={onOpenInstantDemo}
        isAnalysing={false}
        error={null}
        savedBriefs={saved}
        onLoadSavedBrief={onLoadSavedBrief}
        isSignedIn={true}
      />
    );

    expect((screen.getByRole('button', { name: /analyse request/i }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /try bakery example/i }));
    expect(onChangeText).toHaveBeenCalledWith(BAKERY_SAMPLE_TEXT);

    fireEvent.click(screen.getByRole('button', { name: /try studio example/i }));
    expect(onChangeText).toHaveBeenCalledWith(STUDIO_SAMPLE_TEXT);

    fireEvent.click(screen.getByRole('button', { name: /open sample workspace/i }));
    expect(onOpenInstantDemo).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /bakery site/i }));
    expect(onLoadSavedBrief).toHaveBeenCalledWith(saved[0]);

    rerender(
      <IntakeScreen
        requestText="Need a website"
        onChangeText={onChangeText}
        onAnalyse={onAnalyse}
        onOpenInstantDemo={onOpenInstantDemo}
        isAnalysing={false}
        error="Temporary AI error"
        savedBriefs={[]}
        onLoadSavedBrief={onLoadSavedBrief}
        isSignedIn={false}
      />
    );

    expect(screen.getByRole('alert').textContent).toContain('Temporary AI error');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    fireEvent.click(screen.getByRole('button', { name: /analyse request/i }));
    expect(onAnalyse).toHaveBeenCalledTimes(2);
  });

  it('PointsView displays filtered requirements, edits text, deletes, and adds a new requirement', () => {
    const sample = createBakerySampleAnalysis();
    const onCardClick = vi.fn();
    const onChangeLabel = vi.fn();
    const onEditText = vi.fn();
    const onDeletePoint = vi.fn();
    const onAddPoint = vi.fn();

    render(
      <PointsView
        analysis={sample}
        currentLabel="confirmed"
        activePointId={null}
        onCardClick={onCardClick}
        onChangeLabel={onChangeLabel}
        onEditText={onEditText}
        onDeletePoint={onDeletePoint}
        onAddPoint={onAddPoint}
      />
    );

    expect(screen.getByText('Confirmed Requirements')).toBeTruthy();
    expect(screen.getByText('3 items')).toBeTruthy();

    const firstTextarea = screen.getByDisplayValue('Website for a bakery in Coimbatore');
    fireEvent.change(firstTextarea, { target: { value: 'Updated bakery site' } });
    expect(onEditText).toHaveBeenCalledWith('p1', 'Updated bakery site');

    fireEvent.click(screen.getByRole('button', { name: /delete requirement menu page/i }));
    expect(onDeletePoint).toHaveBeenCalledWith('p2');

    fireEvent.change(screen.getByPlaceholderText(/category/i), { target: { value: 'Hosting' } });
    fireEvent.change(screen.getByPlaceholderText(/add a requirement or missing decision/i), {
      target: { value: 'Client owns domain' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add point/i }));
    expect(onAddPoint).toHaveBeenCalledWith('confirmed', 'Hosting', 'Client owns domain');
  });

  it('DeliverablesView toggles completion, edits, deletes, and adds deliverables', () => {
    const sample = createBakerySampleAnalysis();
    const onToggleDone = vi.fn();
    const onEditText = vi.fn();
    const onDelete = vi.fn();
    const onAdd = vi.fn();

    render(
      <DeliverablesView
        checklist={sample.checklist}
        onToggleDone={onToggleDone}
        onEditText={onEditText}
        onDelete={onDelete}
        onAdd={onAdd}
      />
    );

    expect(screen.getByText(`0 of ${sample.checklist.length} completed`)).toBeTruthy();

    const firstCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.click(firstCheckbox);
    expect(onToggleDone).toHaveBeenCalledWith(sample.checklist[0].id, true);

    fireEvent.change(screen.getByDisplayValue(sample.checklist[0].text), {
      target: { value: 'Updated deliverable' },
    });
    expect(onEditText).toHaveBeenCalledWith(sample.checklist[0].id, 'Updated deliverable');

    fireEvent.click(screen.getByRole('button', { name: `Remove deliverable ${sample.checklist[0].text}` }));
    expect(onDelete).toHaveBeenCalledWith(sample.checklist[0].id);

    fireEvent.change(screen.getByPlaceholderText(/add a confirmed deliverable/i), {
      target: { value: 'SSL setup' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add deliverable/i }));
    expect(onAdd).toHaveBeenCalledWith('SSL setup');
  });

  it('QuestionsView renders options, Developer badge, why_it_matters, selection, and developer question form', () => {
    const onToggleSelect = vi.fn();
    const onToggleSelectAll = vi.fn();
    const onChangeStatus = vi.fn();
    const onEditText = vi.fn();
    const onAddDeveloperQuestion = vi.fn();
    const onCopySelected = vi.fn();
    const onCopyAll = vi.fn();
    const onDownloadMarkdown = vi.fn();

    render(
      <QuestionsView
        questions={[
          {
            id: 'q1',
            point_id: 'p1',
            text: 'What is your budget range?',
            priority: 'high',
            status: 'pending',
            options: ['Under ₹20k', '₹20k–50k'],
            why_it_matters: 'Determines architecture.',
          },
          {
            id: 'q2',
            point_id: 'p2',
            text: 'Do you have brand colors?',
            priority: 'medium',
            status: 'answered',
            author: 'developer',
            clientAnswer: 'Rose and charcoal.',
          },
        ]}
        selectedIds={['q1']}
        onToggleSelect={onToggleSelect}
        onToggleSelectAll={onToggleSelectAll}
        onChangeStatus={onChangeStatus}
        onEditText={onEditText}
        onAddDeveloperQuestion={onAddDeveloperQuestion}
        onCopySelected={onCopySelected}
        onCopyAll={onCopyAll}
        onDownloadMarkdown={onDownloadMarkdown}
      />
    );

    expect(screen.getByText('Under ₹20k')).toBeTruthy();
    expect(screen.getByText('₹20k–50k')).toBeTruthy();
    expect(screen.getByText('Determines architecture.')).toBeTruthy();
    expect(screen.getByText('Developer')).toBeTruthy();
    expect(screen.getByText(/Rose and charcoal\./)).toBeTruthy();
    expect(screen.getByText('Critical')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /copy selected \(1\)/i }));
    expect(onCopySelected).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /copy all/i }));
    expect(onCopyAll).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByPlaceholderText(/post a developer question/i), {
      target: { value: 'Need multi-language support?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add developer question/i }));
    expect(onAddDeveloperQuestion).toHaveBeenCalledWith('Need multi-language support?', 'high');
  });

  it('ProjectBriefPanel renders 6 sections and edits section content', () => {
    const onEditSectionContent = vi.fn();
    const brief: ProjectBrief = {
      title: 'Bakery Website Brief',
      summary: 'A website for a bakery in Coimbatore.',
      sections: [
        { heading: 'Project overview', status: 'Confirmed', content: 'Bakery site.', to_confirm: [] },
        { heading: 'Scope and features', status: 'Partly confirmed', content: 'Menu page.', to_confirm: ['Page count'] },
        { heading: 'Design and content', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Brand colors'] },
        { heading: 'Technical setup', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Hosting'] },
        { heading: 'Timeline and budget', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Budget'] },
        { heading: 'After launch', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Support'] },
      ],
    };

    render(<ProjectBriefPanel brief={brief} onEditSectionContent={onEditSectionContent} />);

    expect(screen.getByText('Bakery Website Brief')).toBeTruthy();
    expect(screen.getByText('Partly confirmed')).toBeTruthy();
    expect(screen.getByText('Page count')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Edit Project overview'), {
      target: { value: 'Updated bakery overview.' },
    });
    expect(onEditSectionContent).toHaveBeenCalledWith(0, 'Updated bakery overview.');
  });

  it('SavedBriefsDrawer opens, selects, deletes, and closes on Escape', () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    const sample = createBakerySampleAnalysis();
    const briefs: SavedBriefSummary[] = [
      {
        id: 'b1',
        title: 'Coimbatore Bakery',
        readinessScore: 72,
        updatedAtLabel: 'Dec 12, 12:00 PM',
        hasEdits: true,
        analysis: sample,
      },
    ];

    render(
      <SavedBriefsDrawer
        open={true}
        briefs={briefs}
        activeBriefId="b1"
        loading={false}
        onClose={onClose}
        onSelect={onSelect}
        onDelete={onDelete}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^coimbatore bakery/i }));
    expect(onSelect).toHaveBeenCalledWith(briefs[0]);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /delete saved brief coimbatore bakery/i }));
    expect(onDelete).toHaveBeenCalledWith('b1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
