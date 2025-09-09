import Redis from 'ioredis';
import { 
  BiasMetrics, 
  FairnessReport, 
  BiasDetectionConfig,
  DemographicGroup,
  RecommendationResponse,
  UserProfile
} from '../types/recommendation';

export class BiasDetectionService {
  private redis: Redis;
  private config: BiasDetectionConfig;

  constructor(redis: Redis) {
    this.redis = redis;
    this.config = {
      demographicAttributes: ['gender', 'age', 'location', 'socioeconomicStatus', 'caste'],
      fairnessThresholds: {
        demographicParity: 0.1,
        equalOpportunity: 0.1,
        equalizeddOdds: 0.1,
        calibration: 0.05
      },
      monitoringEnabled: true,
      alertThresholds: {
        biasScore: 0.3,
        disparateImpact: 0.8
      }
    };
  }

  // Analyze bias in recommendations
  async analyzeBias(
    recommendations: RecommendationResponse[],
    userProfiles: UserProfile[]
  ): Promise<BiasMetrics> {
    try {
      const demographicGroups = this.groupByDemographics(userProfiles);
      const biasMetrics: BiasMetrics = {
        overallBiasScore: 0,
        demographicParity: {},
        equalOpportunity: {},
        equalizedOdds: {},
        calibration: {},
        disparateImpact: {},
        representationBias: {},
        popularityBias: 0,
        timestamp: Date.now()
      };

      // Calculate demographic parity
      biasMetrics.demographicParity = await this.calculateDemographicParity(
        recommendations, demographicGroups
      );

      // Calculate equal opportunity
      biasMetrics.equalOpportunity = await this.calculateEqualOpportunity(
        recommendations, demographicGroups
      );

      // Calculate equalized odds
      biasMetrics.equalizedOdds = await this.calculateEqualizedOdds(
        recommendations, demographicGroups
      );

      // Calculate calibration
      biasMetrics.calibration = await this.calculateCalibration(
        recommendations, demographicGroups
      );

      // Calculate disparate impact
      biasMetrics.disparateImpact = await this.calculateDisparateImpact(
        recommendations, demographicGroups
      );

      // Calculate representation bias
      biasMetrics.representationBias = await this.calculateRepresentationBias(
        recommendations, demographicGroups
      );

      // Calculate popularity bias
      biasMetrics.popularityBias = await this.calculatePopularityBias(recommendations);

      // Calculate overall bias score
      biasMetrics.overallBiasScore = this.calculateOverallBiasScore(biasMetrics);

      // Store metrics for monitoring
      await this.storeBiasMetrics(biasMetrics);

      // Check for alerts
      await this.checkBiasAlerts(biasMetrics);

      return biasMetrics;
    } catch (error) {
      console.error('Error analyzing bias:', error);
      throw error;
    }
  }

  // Generate fairness report
  async generateFairnessReport(
    timeRange: { start: Date; end: Date }
  ): Promise<FairnessReport> {
    try {
      const metrics = await this.getBiasMetricsInRange(timeRange);
      
      const report: FairnessReport = {
        timeRange,
        overallFairnessScore: 0,
        biasMetrics: metrics,
        recommendations: [],
        riskAssessment: 'low',
        complianceStatus: {
          gdpr: true,
          equalityAct: true,
          aiEthicsGuidelines: true
        },
        mitigationStrategies: []
      };

      // Calculate overall fairness score
      report.overallFairnessScore = this.calculateFairnessScore(metrics);

      // Generate recommendations
      report.recommendations = this.generateFairnessRecommendations(metrics);

      // Assess risk level
      report.riskAssessment = this.assessRiskLevel(metrics);

      // Check compliance
      report.complianceStatus = this.checkCompliance(metrics);

      // Suggest mitigation strategies
      report.mitigationStrategies = this.suggestMitigationStrategies(metrics);

      return report;
    } catch (error) {
      console.error('Error generating fairness report:', error);
      throw error;
    }
  }

  // Mitigate bias in recommendations
  async mitigateBias(
    recommendations: RecommendationResponse[],
    userProfiles: UserProfile[],
    strategy: string = 'reranking'
  ): Promise<RecommendationResponse[]> {
    try {
      switch (strategy) {
        case 'reranking':
          return this.rerankForFairness(recommendations, userProfiles);
        case 'diversification':
          return this.diversifyRecommendations(recommendations, userProfiles);
        case 'calibration':
          return this.calibrateRecommendations(recommendations, userProfiles);
        default:
          return recommendations;
      }
    } catch (error) {
      console.error('Error mitigating bias:', error);
      return recommendations;
    }
  }

  // Private methods for bias calculations
  private groupByDemographics(userProfiles: UserProfile[]): Map<string, DemographicGroup> {
    const groups = new Map<string, DemographicGroup>();

    for (const attribute of this.config.demographicAttributes) {
      const attributeGroups = new Map<string, UserProfile[]>();

      for (const profile of userProfiles) {
        const value = profile.demographics?.[attribute] || 'unknown';
        if (!attributeGroups.has(value)) {
          attributeGroups.set(value, []);
        }
        attributeGroups.get(value)!.push(profile);
      }

      for (const [value, profiles] of attributeGroups) {
        const groupKey = `${attribute}:${value}`;
        groups.set(groupKey, {
          attribute,
          value,
          users: profiles,
          size: profiles.length
        });
      }
    }

    return groups;
  }

  private async calculateDemographicParity(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const parity: Record<string, number> = {};

    for (const [groupKey, group] of groups) {
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );

      const positiveRate = groupRecommendations.length > 0 
        ? groupRecommendations.filter(rec => rec.confidence > 0.7).length / groupRecommendations.length
        : 0;

      parity[groupKey] = positiveRate;
    }

    return parity;
  }

  private async calculateEqualOpportunity(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const opportunity: Record<string, number> = {};

    for (const [groupKey, group] of groups) {
      // Calculate true positive rate for each group
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );

      const truePositiveRate = this.calculateTruePositiveRate(groupRecommendations);
      opportunity[groupKey] = truePositiveRate;
    }

    return opportunity;
  }

  private async calculateEqualizedOdds(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const odds: Record<string, number> = {};

    for (const [groupKey, group] of groups) {
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );

      const tpr = this.calculateTruePositiveRate(groupRecommendations);
      const fpr = this.calculateFalsePositiveRate(groupRecommendations);
      
      odds[groupKey] = Math.abs(tpr - fpr);
    }

    return odds;
  }

  private async calculateCalibration(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const calibration: Record<string, number> = {};

    for (const [groupKey, group] of groups) {
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );

      const calibrationScore = this.calculateCalibrationScore(groupRecommendations);
      calibration[groupKey] = calibrationScore;
    }

    return calibration;
  }

  private async calculateDisparateImpact(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const impact: Record<string, number> = {};
    const rates: Record<string, number> = {};

    // Calculate selection rates for each group
    for (const [groupKey, group] of groups) {
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );

      rates[groupKey] = groupRecommendations.length / group.size;
    }

    // Calculate disparate impact ratios
    const maxRate = Math.max(...Object.values(rates));
    for (const [groupKey, rate] of Object.entries(rates)) {
      impact[groupKey] = maxRate > 0 ? rate / maxRate : 1;
    }

    return impact;
  }

  private async calculateRepresentationBias(
    recommendations: RecommendationResponse[],
    groups: Map<string, DemographicGroup>
  ): Promise<Record<string, number>> {
    const representation: Record<string, number> = {};

    const totalUsers = Array.from(groups.values()).reduce((sum, group) => sum + group.size, 0);

    for (const [groupKey, group] of groups) {
      const expectedRepresentation = group.size / totalUsers;
      const groupRecommendations = recommendations.filter(rec => 
        group.users.some(user => user.id === rec.userId)
      );
      const actualRepresentation = groupRecommendations.length / recommendations.length;

      representation[groupKey] = Math.abs(expectedRepresentation - actualRepresentation);
    }

    return representation;
  }

  private async calculatePopularityBias(recommendations: RecommendationResponse[]): Promise<number> {
    // Calculate Gini coefficient for course popularity distribution
    const courseFrequency = new Map<string, number>();

    for (const rec of recommendations) {
      for (const course of rec.courses) {
        courseFrequency.set(course.id, (courseFrequency.get(course.id) || 0) + 1);
      }
    }

    const frequencies = Array.from(courseFrequency.values()).sort((a, b) => a - b);
    return this.calculateGiniCoefficient(frequencies);
  }

  private calculateOverallBiasScore(metrics: BiasMetrics): number {
    const scores = [
      Math.max(...Object.values(metrics.demographicParity || {})),
      Math.max(...Object.values(metrics.equalOpportunity || {})),
      Math.max(...Object.values(metrics.equalizedOdds || {})),
      Math.max(...Object.values(metrics.calibration || {})),
      1 - Math.min(...Object.values(metrics.disparateImpact || {})),
      Math.max(...Object.values(metrics.representationBias || {})),
      metrics.popularityBias
    ].filter(score => !isNaN(score));

    return scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
  }

  private calculateTruePositiveRate(recommendations: RecommendationResponse[]): number {
    // Placeholder - implement based on your ground truth data
    return Math.random() * 0.3 + 0.7; // Mock value
  }

  private calculateFalsePositiveRate(recommendations: RecommendationResponse[]): number {
    // Placeholder - implement based on your ground truth data
    return Math.random() * 0.2; // Mock value
  }

  private calculateCalibrationScore(recommendations: RecommendationResponse[]): number {
    // Calculate calibration between predicted confidence and actual outcomes
    return Math.random() * 0.1; // Mock value
  }

  private calculateGiniCoefficient(values: number[]): number {
    if (values.length === 0) return 0;

    const n = values.length;
    const sum = values.reduce((a, b) => a + b, 0);
    
    if (sum === 0) return 0;

    let numerator = 0;
    for (let i = 0; i < n; i++) {
      numerator += (2 * (i + 1) - n - 1) * values[i];
    }

    return numerator / (n * sum);
  }

  private async storeBiasMetrics(metrics: BiasMetrics): Promise<void> {
    const key = `bias_metrics:${Date.now()}`;
    await this.redis.setex(key, 86400 * 7, JSON.stringify(metrics)); // Store for 7 days
  }

  private async checkBiasAlerts(metrics: BiasMetrics): Promise<void> {
    if (metrics.overallBiasScore > this.config.alertThresholds.biasScore) {
      // Trigger alert
      console.warn('High bias detected:', metrics.overallBiasScore);
    }

    const minDisparateImpact = Math.min(...Object.values(metrics.disparateImpact || {}));
    if (minDisparateImpact < this.config.alertThresholds.disparateImpact) {
      console.warn('Disparate impact detected:', minDisparateImpact);
    }
  }

  private async getBiasMetricsInRange(timeRange: { start: Date; end: Date }): Promise<BiasMetrics[]> {
    // Placeholder - implement based on your storage strategy
    return [];
  }

  private calculateFairnessScore(metrics: BiasMetrics[]): number {
    if (metrics.length === 0) return 1;
    
    const avgBiasScore = metrics.reduce((sum, m) => sum + m.overallBiasScore, 0) / metrics.length;
    return Math.max(0, 1 - avgBiasScore);
  }

  private generateFairnessRecommendations(metrics: BiasMetrics[]): string[] {
    const recommendations: string[] = [];

    if (metrics.some(m => m.overallBiasScore > 0.3)) {
      recommendations.push('Implement bias mitigation strategies in recommendation algorithms');
    }

    if (metrics.some(m => m.popularityBias > 0.5)) {
      recommendations.push('Increase diversity in recommendations to reduce popularity bias');
    }

    return recommendations;
  }

  private assessRiskLevel(metrics: BiasMetrics[]): 'low' | 'medium' | 'high' {
    const maxBiasScore = Math.max(...metrics.map(m => m.overallBiasScore));
    
    if (maxBiasScore > 0.5) return 'high';
    if (maxBiasScore > 0.3) return 'medium';
    return 'low';
  }

  private checkCompliance(metrics: BiasMetrics[]): any {
    return {
      gdpr: metrics.every(m => m.overallBiasScore < 0.4),
      equalityAct: metrics.every(m => m.overallBiasScore < 0.3),
      aiEthicsGuidelines: metrics.every(m => m.overallBiasScore < 0.2)
    };
  }

  private suggestMitigationStrategies(metrics: BiasMetrics[]): string[] {
    const strategies: string[] = [];

    if (metrics.some(m => m.popularityBias > 0.4)) {
      strategies.push('Implement diversity injection in recommendations');
    }

    if (metrics.some(m => Object.values(m.demographicParity || {}).some(v => v > 0.1))) {
      strategies.push('Apply demographic parity constraints');
    }

    return strategies;
  }

  private async rerankForFairness(
    recommendations: RecommendationResponse[],
    userProfiles: UserProfile[]
  ): Promise<RecommendationResponse[]> {
    // Implement fairness-aware reranking
    return recommendations;
  }

  private async diversifyRecommendations(
    recommendations: RecommendationResponse[],
    userProfiles: UserProfile[]
  ): Promise<RecommendationResponse[]> {
    // Implement diversity-based mitigation
    return recommendations;
  }

  private async calibrateRecommendations(
    recommendations: RecommendationResponse[],
    userProfiles: UserProfile[]
  ): Promise<RecommendationResponse[]> {
    // Implement calibration-based mitigation
    return recommendations;
  }
}
