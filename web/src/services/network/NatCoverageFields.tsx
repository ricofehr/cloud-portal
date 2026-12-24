import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import type { NatCoverage } from './routers';

/** A coverage that names at least one subnetwork when it does not cover them all. */
export function isCompleteCoverage(coverage: NatCoverage): boolean {
  return coverage.all || coverage.subnetworks.length > 0;
}

/** The coverage restricted to the subnetworks offered. */
export function coverageWithin(coverage: NatCoverage, offered: string[]): NatCoverage {
  return coverage.all ? coverage : { all: false, subnetworks: coverage.subnetworks.filter((name) => offered.includes(name)) };
}

interface NatCoverageFieldsProps {
  coverage: NatCoverage;
  /** The subnetworks of the NAT's network in its region. */
  offered: string[];
  onChange: (coverage: NatCoverage) => void;
}

export function NatCoverageFields({ coverage, offered, onChange }: NatCoverageFieldsProps) {
  const chosen = coverage.all ? [] : coverage.subnetworks;
  const toggle = (name: string, checked: boolean) =>
    onChange({ all: false, subnetworks: checked ? [...chosen, name] : chosen.filter((other) => other !== name) });

  return (
    <FormControl>
      <FormLabel id="nat-coverage">Coverage</FormLabel>
      <RadioGroup
        aria-labelledby="nat-coverage"
        value={coverage.all ? 'all' : 'list'}
        onChange={(event) => onChange(event.target.value === 'all' ? { all: true } : { all: false, subnetworks: chosen })}
      >
        <FormControlLabel value="all" control={<Radio />} label="All subnetworks of the region" />
        <FormControlLabel value="list" control={<Radio />} label="Chosen subnetworks" />
      </RadioGroup>
      {!coverage.all && (
        <FormGroup role="group" aria-label="Subnetworks" sx={{ pl: 4 }}>
          {offered.map((name) => (
            <FormControlLabel
              key={name}
              label={name}
              control={<Checkbox checked={chosen.includes(name)} onChange={(event) => toggle(name, event.target.checked)} />}
            />
          ))}
          <FormHelperText error={chosen.length === 0}>
            {offered.length === 0
              ? 'The network has no subnetwork in this region.'
              : 'Choose at least one subnetwork of the network in this region.'}
          </FormHelperText>
        </FormGroup>
      )}
    </FormControl>
  );
}
