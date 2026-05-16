import { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type GestureType = 'NONE' | 'POINT' | 'GRAB' | 'EXPAND' | 'SCROLL';

export interface GestureState {
  type: GestureType;
  cursor: { x: number; y: number };
  scale: number;
  scrollDelta: number;
  isLocked: boolean;
  expansion: number; // Current average distance d_bar
}

/**
 * Hand Landmark Indices based on MediaPipe:
 * 0: WRIST
 * 1-4: THUMB (4 is tip)
 * 5-8: INDEX (8 is tip)
 * 9-12: MIDDLE (12 is tip)
 * 13-16: RING (16 is tip)
 * 17-20: PINKY (20 is tip)
 * Palm center often approximated as point 9 (Middle MCP) or average of MCPs
 */
export class GestureEngine {
  private lastDBar: number = 0;
  private referenceDBar: number = 0;
  private isGrabbing: boolean = false;
  
  // Deadzone and thresholds
  private readonly EXPAND_THRESHOLD = 0.05; // 5%
  private readonly GRAB_TRANSITION_THRESHOLD = 0.08;

  /**
   * Calculates the expansion distance d_bar using Euclidean distance from center 
   * to all 5 fingertips.
   */
  public calculateDBar(landmarks: NormalizedLandmark[]): number {
    const center = landmarks[9]; // Middle MCP as center
    const tips = [landmarks[4], landmarks[8], landmarks[12], landmarks[16], landmarks[20]];
    
    const sumDist = tips.reduce((sum, tip) => {
      const dx = tip.x - center.x;
      const dy = tip.y - center.y;
      const dz = tip.z - center.z;
      return sum + Math.sqrt(dx * dx + dy * dy + dz * dz);
    }, 0);
    
    return sumDist / 5;
  }

  /**
   * Normalization unit: distance between index-finger-mcp (5) and pinky-finger-mcp (17)
   */
  public getNormalizationUnit(landmarks: NormalizedLandmark[]): number {
    const p1 = landmarks[5];
    const p2 = landmarks[17];
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
  }

  public analyze(landmarks: NormalizedLandmark[]): GestureState {
    const dBar = this.calculateDBar(landmarks);
    const unit = this.getNormalizationUnit(landmarks);
    
    // Normalize dBar relative to hand size in image to handle camera distance
    const normalizedDBar = dBar / unit;

    // Detect fingers extended
    // Simplified: check if tip is higher than pipette joint for 4 fingers
    const isIndexExtended = landmarks[8].y < landmarks[6].y;
    const isMiddleExtended = landmarks[12].y < landmarks[10].y;
    const isRingExtended = landmarks[16].y < landmarks[14].y;
    const isPinkyExtended = landmarks[20].y < landmarks[18].y;
    const isThumbExtended = landmarks[4].x < landmarks[3].x; // Crude check

    let type: GestureType = 'NONE';
    let isLocked = this.isGrabbing;

    // Grab Logic: If all fingers closed
    const fingersClosedCount = [isIndexExtended, isMiddleExtended, isRingExtended, isPinkyExtended].filter(e => !e).length;
    
    if (fingersClosedCount >= 3) {
      if (!this.isGrabbing) {
        this.referenceDBar = normalizedDBar;
        this.isGrabbing = true;
      }
      type = 'GRAB';
    } else {
      this.isGrabbing = false;
      
      // Expand Logic: If was grabbing and now opening
      if (fingersClosedCount === 0) {
        type = 'EXPAND';
      } else if (isIndexExtended && fingersClosedCount >= 3) {
        type = 'POINT';
      } else if (!isIndexExtended && !isMiddleExtended && !isRingExtended && !isPinkyExtended) {
          // Already handled by grab but for clarity
          type = 'GRAB';
      } else {
          // Check for scroll: index & middle extended together
          if (isIndexExtended && isMiddleExtended && !isRingExtended && !isPinkyExtended) {
              type = 'SCROLL';
          } else if (isIndexExtended) {
              type = 'POINT';
          }
      }
    }

    // Expansion ratio
    let scale = 1;
    if (this.referenceDBar > 0) {
        const diff = Math.abs(normalizedDBar - this.referenceDBar);
        if (diff > this.EXPAND_THRESHOLD) {
            scale = normalizedDBar / this.referenceDBar;
        }
    }

    return {
      type,
      cursor: { x: landmarks[8].x, y: landmarks[8].y }, // Index tip
      scale,
      scrollDelta: landmarks[9].y, // Use middle MCP for scroll position
      isLocked: this.isGrabbing,
      expansion: normalizedDBar
    };
  }
}
