/** Regex vocabulary for the software and AI/ML/infrastructure role classifier. */

export const explicitSoftwareTitle =
  /\b(?:software (?:(?:qa|test|quality) )?(?:engineer|developer|architect|programmer|lead|intern)|swe|sde|sdet|(?:front[- ]?end|back[- ]?end|full[- ]?stack) (?:engineer|developer|architect|programmer|lead|intern|manager|director)|web (?:engineer|developer)|mobile (?:engineer|developer)|(?:ios|android) (?:engineer|developer)|distributed systems (?:engineer|developer|architect|lead|manager|intern)|sre|site reliability (?:engineer|architect|lead|manager|director|intern)|devops|devsecops|mlops|cloud engineer|data engineer|(?:machine learning|ml|ai|deep learning|nlp|computer vision) (?:systems |research )?(?:engineer|researcher|architect|scientist|intern|fellow)|llm engineer|(?:application security|product security) engineer|compiler engineer|kernel engineer|graphics engineer|firmware engineer|embedded software (?:engineer|developer|architect|lead|manager|intern)|developer advocate|developer (?:experience|relations|tools) (?:engineer|developer|architect|lead|manager|director|intern)|release engineer|build engineer)\b/iu;

export const domainSensitiveEngineeringTitle =
  /\b(?:platform engineer|infrastructure engineer|systems? (?:engineer|developer|programmer)|security engineer|embedded (?:engineer|systems)|founding (?:engineer|developer)|product engineer|forward deployed engineer|member of technical staff|qa (?:automation )?engineer|test (?:automation )?engineer|tech(?:nical)? lead)\b/iu;

export const explicitSoftwareSpecialty =
  /^(?:(?:software|web|mobile|ios|android|cloud|data|ml|machine learning|ai|compiler|kernel|graphics|firmware|release|build|embedded software|front[- ]?end|back[- ]?end|full[- ]?stack|distributed systems|site reliability) (?:engineering|development)|front[- ]?end|back[- ]?end|full[- ]?stack|machine learning|ml|ai|artificial intelligence|deep learning|nlp|natural language processing|computer vision|generative ai|llms?|distributed systems|developer (?:experience|relations|tools)|sre|devops|devsecops|mlops|swe|sde|sdet)$/iu;

export const domainSensitiveSpecialty =
  /^(?:(?:platform|infrastructure|systems?|security|qa|test|embedded) )?engineering$/iu;

export const nonSoftwareDiscipline =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power electronics|hvac)\b/iu;

export const nonSoftwareDisciplineRole =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power electronics|hvac) (?:(?:design|systems?|test|qa|quality|validation|verification|reliability|hardware|automation|production|process|project|field|operations|controls?|integration|safety|power|packaging|tooling|infrastructure|platform) )?(?:engineer(?:ing)?(?: (?:manager|director|lead|intern))?|technician|architect|specialist|manager|director|lead|intern)\b/iu;

export const nonSoftwareEngineeringRole =
  /\b(?:sales|solutions?|customer|support|field) (?:engineer|engineering|architect|developer)\b/iu;

export const nonSoftwareOccupation =
  /\b(?:account executive|recruiter|recruiting|talent acquisition|technical writer|sales (?:manager|rep|representative|director|lead|specialist|associate|development)|customer success|(?:product|brand|growth|content|field) marketing|(?:product|program|project|technical program|operations) manager|coordinator|(?:general )?counsel|attorney|accountant|controller|payroll|executive assistant|office manager|help desk|desktop support|network technician|quality assurance technician|(?:product|brand|graphic|ux|ui|web|visual|interaction|front[- ]?end) designer|copywriter)\b/iu;

export const engineeringDept =
  /\b(?:engineering|software|technology|tech|r&d|research & development|platform|infrastructure|data & ai|ai & ml)\b/iu;

export const nonSweDept =
  /\b(?:sales|solutions|customer|support|marketing|finance|legal|people|human resources|hr|talent|recruiting|design|facilities|operations)\b/iu;

export const genericEngineer = /\b(?:engineer|developer|programmer|architect|swe)\b/iu;

export const developerTeamNoun =
  /\bdeveloper (?:tools|experience|relations|marketing|ecosystem|community|education|portal|platform|enablement|operations|programs?)\b/giu;

export const roleSegmentHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|strategist|editor|planner|producer|officer|administrator|swe|sde|sdet|sre|devops|devsecops|mlops)\b/iu;

export const trailingMetadataWord =
  / (?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|distributed|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9])$/iu;

export const leadingMetadataWord =
  /^(?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|(?:ic|[lpmets])[1-9]) /iu;

export const roleEndingHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|strategist|editor|planner|producer|officer|administrator|swe|sde|sdet|sre|devops|devsecops|mlops)(?: (?:i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9]))?$/iu;

export const standalonePrefix =
  /^(?:(?:(?:senior|sr\.?|junior|jr\.?|associate|staff|principal|executive|group|distinguished|chief|interim|acting|founding) )?(?:intern|fellow|apprentice|co-?op|manager|director|vp|vice president|svp|evp|head|team lead|tech(?:nical)? lead|(?:(?:research|applied) )?(?:scientist|researcher)|(?:research|applied) (?:engineer|intern|fellow|apprentice|co-?op|manager|director|head|lead)|lead)|internship|(?:new|university|campus) grad(?:uate)?|early career|entry[- ]?level|campus(?: hire)?|university hire|rotational(?: program)?|senior|sr\.?|junior|jr\.?|associate|staff|principal|founding|distinguished)$/iu;

export const leadingStandalonePrefix =
  /^(?:(?:(?:senior|sr\.?|junior|jr\.?|associate|staff|principal|executive|group|distinguished|chief|interim|acting|founding) )?(?:intern|fellow|apprentice|co-?op|manager|director|vp|vice president|svp|evp|head|team lead|tech(?:nical)? lead|(?:(?:research|applied) )?(?:scientist|researcher)|(?:research|applied) (?:engineer|intern|fellow|apprentice|co-?op|manager|director|head|lead)|lead)|internship|(?:new|university|campus) grad(?:uate)?|early career|entry[- ]?level|campus(?: hire)?|university hire|rotational(?: program)?|senior|sr\.?|junior|jr\.?|associate|staff|principal|founding|distinguished)(?: (?:of|in))? /iu;

export const trailingRoleSuffix =
  / (?:engineer|developer|programmer|architect|manager|director|senior vice president|executive vice president|vice president|vp|svp|evp|head|team lead|tech(?:nical)? lead|lead|intern|fellow|apprentice|co-?op|internship)$/iu;

export const genericSeniorEngineer =
  /\b(?:senior|sr\.?|staff|principal|founding|lead|associate) engineer\b/iu;

export const seasonOrYearToken =
  /\b(?:summer|fall|winter|spring(?![- ]?(?:boot|framework|mvc)\b)|20\d{2}(?:[/-](?:20)?\d{2})?)\b/giu;

export const ignorableMetadataSegment =
  /^(?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|distributed|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9])$/iu;
