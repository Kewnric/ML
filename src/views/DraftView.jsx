import { useEffect, useMemo, useRef, useState } from 'react';
import { isBanSlot } from '../lib/draft.js';
import { useBackHandler } from '../lib/android.js';
import { SHORT_LANDSCAPE, useMediaQuery } from '../hooks/useMediaQuery.js';
import { graphOptions } from '../lib/scoring.js';
import { lineupSkills } from '../lib/skillGroups.js';
import { Icons } from '../components/Icons.jsx';
import HeroAvatar, { heroName } from '../components/HeroAvatar.jsx';
import { JUNGLE_META } from '../data/meta.js';
import DraftBoard from '../components/DraftBoard.jsx';
import GamePlanCard from '../components/GamePlanCard.jsx';
import HeroPicker from '../components/HeroPicker.jsx';
import RankingPanel from '../components/RankingPanel.jsx';
import StatSheet from '../components/StatSheet.jsx';

const TAKEN_LABELS = { ally: 'Ally', enemy: 'Enemy', allyBans: 'Banned', enemyBans: 'Banned' };
// Drag data types, so the board ignores files, links and text dragged in from elsewhere.
const HERO_TYPE = 'application/x-jungleros-hero';
const FROM_TYPE = 'application/x-jungleros-from';
const FROM_PICKER = 'picker';

const slotKey = (slot) => `${slot.group}:${slot.index}`;
const parseSlotKey = (key) => {
    const [group, index] = key.split(':');
    return { group, index: Number(index) };
};
const isHeroDrag = (e) => Array.from(e.dataTransfer.types).includes(HERO_TYPE);

// The live draft: enemy slots on top, your options and the chosen jungler's stat sheet under them, every jungler ranked beside it.
// Heroes can be tapped into the highlighted slot or dragged onto any slot; dragging a slot onto the hero list removes it.
const BLIND_SHOWN = 6;

// Before the first enemy pick: the junglers to pick blind, from your whole tier lists, comfort and the meta.
function BlindPicks({ blind, metaTiers, onAddEnemy }) {
    const shown = (blind || []).slice(0, BLIND_SHOWN);
    return (
        <div className="panel p-4 lg:p-6 short:p-2.5 animate-fadeIn">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="display text-2xl lg:text-3xl short:text-xl">Blind pick</p>
                <button type="button" onClick={onAddEnemy} className="btn btn-primary lg:hidden short:!min-h-[2rem]">Add enemy</button>
            </div>
            <p className="text-sm text-fg-muted mt-1 short:hidden">No enemy picks yet, so these are ranked on each jungler's whole tier list and your comfort{metaTiers ? `, plus the meta (patch ${JUNGLE_META.patch})` : ''}. Add the first enemy pick to counter them.</p>
            {shown.length === 0 ? (
                <p className="text-sm text-fg-muted mt-3">All of your junglers are picked or banned.</p>
            ) : (
                <ol className="mt-3 short:mt-2 grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-2 short:gap-1.5">
                    {shown.map((entry, index) => (
                        <li key={entry.id} className={`flex items-center gap-2.5 border bg-ink-3 p-2 short:py-1 ${index === 0 ? 'border-accent' : 'border-line'}`}>
                            <span className="label text-fg-faint w-4 text-center shrink-0">{index + 1}</span>
                            <HeroAvatar heroId={entry.id} className="w-10 h-10 short:w-9 short:h-9 shrink-0" />
                            <div className="min-w-0 flex-1">
                                <div className="font-semibold text-fg truncate">{heroName(entry.id)}</div>
                                <div className="text-xs text-fg-muted truncate">
                                    {entry.rated ? `Tier list avg ${Math.round(entry.overall)}` : 'No ratings yet'}{entry.comfort ? ` · comfort ${entry.comfort}` : ''}
                                </div>
                            </div>
                            {entry.meta && <span title={`Meta tier ${entry.meta}`} className={`t-${entry.meta} label text-[11px] px-1.5 shrink-0`}>META {entry.meta}</span>}
                            <span className="display text-2xl w-10 text-right shrink-0">{Math.round(entry.total)}</span>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

export default function DraftView({ draftState, enemyOnly, defaultBanCount, comfortWeight, metaTiers, scoring, skillGroups, banIdeas, allyJunglers, onlyPool, setOnlyPool, safeOnly, setSafeOnly, hasPool, onSetTier, onSetComfort, onOpenTierLists, onOpenComfort, onEditNotes, resultLog, voice, voiceBar }) {
    const { draft, activeSlot } = draftState;
    const [viewedId, setViewedId] = useState(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [dragFrom, setDragFrom] = useState(null); // FROM_PICKER or a slot key while a hero is dragged
    const [overSlot, setOverSlot] = useState(null);
    const sheetRef = useRef(null);
    // A phone turned sideways (often next to the game): the board on the left, the picks on the right, so the
    // top pick shows without scrolling.
    const sideBySide = useMediaQuery(SHORT_LANDSCAPE);
    useBackHandler(pickerOpen, () => setPickerOpen(false), 1);

    const takenLabels = useMemo(() => {
        const labels = {};
        Object.entries(TAKEN_LABELS).forEach(([group, label]) => {
            draft[group].forEach((heroId) => { if (heroId) labels[heroId] = label; });
        });
        return labels;
    }, [draft]);

    const enemyIds = draft.enemy.filter(Boolean);
    const skills = useMemo(() => lineupSkills(skillGroups, enemyIds), [skillGroups, enemyIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

    // Any new pick or ban can reorder everything, so go back to the top pick.
    const lineupKey = `${enemyIds.join()}|${scoring.unavailable.map((entry) => entry.id).join()}`;
    useEffect(() => { setViewedId(null); }, [lineupKey]);

    const { top } = scoring;
    const viewed = (viewedId && scoring.ranked.find((entry) => entry.id === viewedId)) || top;

    const options = graphOptions(scoring.ranked, viewed ? viewed.id : null);
    const rankOfViewed = viewed ? scoring.ranked.findIndex((entry) => entry.id === viewed.id) + 1 : null;

    const openOption = (id) => setViewedId(top && id === top.id ? null : id);

    // A locked-in jungler stays on the game plan even if a filter hides them, unless they're picked or banned.
    const lockedEntry = draft.lockedJungler && !scoring.unavailable.some((entry) => entry.id === draft.lockedJungler)
        ? scoring.entries.find((entry) => entry.id === draft.lockedJungler) || null
        : null;

    const selectEntry = (id) => {
        if (lockedEntry) draftState.setLocked(null);
        openOption(id);
        // On phones and small windows the list sits under the sheet, so bring the sheet into view.
        if (window.matchMedia('(max-width: 1279px)').matches && sheetRef.current) sheetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const selectSlot = (slot) => {
        draftState.selectSlot(slot);
        setPickerOpen(true);
    };

    const pick = (heroId) => {
        const fillingBans = enemyOnly && isBanSlot(activeSlot);
        draftState.pickHero(heroId);
        if (!fillingBans) setPickerOpen(false);
    };

    const startDrag = (e, from, heroId) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(HERO_TYPE, heroId);
        e.dataTransfer.setData(FROM_TYPE, from);
        // Changing the page while the browser is still starting the drag can cancel it, so wait a tick.
        setTimeout(() => setDragFrom(from), 0);
    };
    const endDrag = () => {
        setDragFrom(null);
        setOverSlot(null);
    };

    const drag = {
        overSlot,
        onStart: (e, slot, heroId) => startDrag(e, slotKey(slot), heroId),
        onEnd: endDrag,
        onOver: (e, slot) => {
            if (!isHeroDrag(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (!overSlot || slotKey(overSlot) !== slotKey(slot)) setOverSlot(slot);
        },
        onLeave: (slot) => {
            if (overSlot && slotKey(overSlot) === slotKey(slot)) setOverSlot(null);
        },
        onDrop: (e, slot) => {
            if (!isHeroDrag(e)) return;
            e.preventDefault();
            const heroId = e.dataTransfer.getData(HERO_TYPE);
            const from = e.dataTransfer.getData(FROM_TYPE);
            if (from === FROM_PICKER) draftState.placeHero(slot, heroId);
            else if (from) draftState.moveHero(parseSlotKey(from), slot);
            endDrag();
        },
    };

    const draggingFromSlot = Boolean(dragFrom) && dragFrom !== FROM_PICKER;

    const handleDropBack = (e) => {
        if (!isHeroDrag(e)) return;
        e.preventDefault();
        const from = e.dataTransfer.getData(FROM_TYPE);
        if (from && from !== FROM_PICKER) draftState.clearSlot(parseSlotKey(from));
        endDrag();
    };

    const board = (
        <>
            <DraftBoard draftState={draftState} enemyOnly={enemyOnly} defaultBanCount={defaultBanCount} drag={drag} onSelectSlot={selectSlot} skills={skills} voice={voice} voiceBar={voiceBar} />

            {allyJunglers.length > 0 && (
                <p role="status" className="mx-3 lg:mx-5 mt-3 flex items-start gap-2 border border-accent px-3 py-2 text-sm text-fg">
                    <Icons.Info size={15} className="shrink-0 mt-0.5 text-accent" />
                    <span>Your team already has {allyJunglers.map(heroName).join(' and ')}, who usually {allyJunglers.length === 1 ? 'jungles' : 'jungle'}. If you're jungling, ask for a lane swap.</span>
                </p>
            )}
        </>
    );

    const sheet = (
        <>
            {scoring.mode === 'waiting' ? (
                <BlindPicks blind={scoring.blind} metaTiers={metaTiers} onAddEnemy={() => setPickerOpen(true)} />
            ) : lockedEntry ? (
                <GamePlanCard entry={lockedEntry} skills={skills} onUnlock={() => draftState.setLocked(null)} onEditNotes={(enemyId) => onEditNotes(lockedEntry.id, enemyId)} resultLog={resultLog} />
            ) : viewed ? (
                <StatSheet entry={viewed} top={top} rank={rankOfViewed} options={options} onSelectOption={openOption} comfortWeight={comfortWeight} hasPool={hasPool} isTopOverall={!top || viewed.id === top.id}
                    onBackToTop={() => setViewedId(null)} onLockIn={draftState.setLocked} onOpenComfort={onOpenComfort} resultLog={resultLog}
                    // An edit can reorder the ranking, so stay on this jungler instead of jumping to a new top pick.
                    onSetTier={(matchup, tier) => { setViewedId(viewed.id); onSetTier(viewed.id)(matchup, tier); }}
                    onSetComfort={(junglerId, level) => { setViewedId(viewed.id); onSetComfort(junglerId, level); }} />
            ) : (
                <div className="panel p-8 text-center space-y-3">
                    <p className="display text-2xl">No jungler left to pick</p>
                    <p className="text-sm text-fg-muted">{safeOnly && scoring.hiddenCounters > 0 ? 'Every available jungler has a D against this lineup. Turn off Safe picks to see them.' : onlyPool && hasPool ? 'Nobody in your pool is still available. Turn off My pool to see everyone.' : 'All of your junglers are picked or banned. Add more in Tier lists.'}</p>
                    {safeOnly && scoring.hiddenCounters > 0
                        ? <button type="button" onClick={() => setSafeOnly(false)} className="btn">Turn off Safe picks</button>
                        : <button type="button" onClick={onOpenTierLists} className="btn">Open tier lists</button>}
                </div>
            )}
        </>
    );

    const ranking = <RankingPanel scoring={scoring} enemySlots={draft.enemy} viewedId={viewed ? viewed.id : null} onSelect={selectEntry} onlyPool={onlyPool} setOnlyPool={setOnlyPool} safeOnly={safeOnly} setSafeOnly={setSafeOnly} hasPool={hasPool} onOpenTierLists={onOpenTierLists} takenLabels={takenLabels} />;

    return (
        <div className="flex-1 min-w-0 min-h-0 flex">
            <HeroPicker open={pickerOpen} onClose={() => setPickerOpen(false)} activeSlot={activeSlot} takenLabels={takenLabels} banIdeas={banIdeas} onPick={pick}
                onChooseEnemySlot={(index) => draftState.selectSlot({ group: 'enemy', index })} onUndo={draftState.undo}
                dragging={draggingFromSlot} onDragStart={(e, heroId) => startDrag(e, FROM_PICKER, heroId)} onDragEnd={endDrag} onDropBack={handleDropBack} />

            {sideBySide ? (
                <div className="flex-1 min-w-0 min-h-0 flex">
                    <div className="w-[48%] max-w-[460px] shrink-0 min-h-0 overflow-y-auto scroll-thin border-r border-line">
                        {board}
                    </div>
                    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto scroll-thin">
                        <div ref={sheetRef} className="p-2">{sheet}</div>
                        {ranking}
                    </div>
                </div>
            ) : (
                <div className="flex-1 min-w-0 min-h-0 overflow-y-auto scroll-thin xl:overflow-hidden xl:flex">
                    <div className="xl:flex-1 xl:min-w-0 xl:overflow-y-auto scroll-thin">
                        {board}
                        <div ref={sheetRef} className="p-3 lg:p-5 scroll-mt-32">{sheet}</div>
                    </div>
                    <div className="xl:w-[400px] 2xl:w-[432px] xl:shrink-0 xl:min-h-0">{ranking}</div>
                </div>
            )}
        </div>
    );
}
