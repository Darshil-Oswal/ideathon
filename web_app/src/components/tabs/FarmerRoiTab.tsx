import type { SimulationInputs, SimulationOutput, SystemDiagnosis } from '../../core/types';
import { FarmerAlertPhone } from '../farmer/FarmerAlertPhone';
import { RoiEconomicsPanel } from '../farmer/RoiEconomicsPanel';

interface FarmerRoiTabProps {
  inputs: SimulationInputs;
  sim: SimulationOutput;
  diagnosis: SystemDiagnosis;
  onSimulateFlush: () => void;
}

export function FarmerRoiTab({
  inputs,
  sim,
  diagnosis,
  onSimulateFlush,
}: FarmerRoiTabProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="flex flex-col lg:col-span-5">
        <FarmerAlertPhone
          inputs={inputs}
          sim={sim}
          diagnosis={diagnosis}
          onSimulateFlush={onSimulateFlush}
        />
      </div>
      <div className="flex flex-col lg:col-span-7">
        <RoiEconomicsPanel />
      </div>
    </div>
  );
}
